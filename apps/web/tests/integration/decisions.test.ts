import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { createTenant, addMember } from "./fixtures";
import { messages, teams } from "@/db/schema";
import { scoped } from "@/lib/db";
import { saveIncoming } from "@/lib/inbound";
import { checkConversation } from "@/lib/check-conversation";
import { catalog, metadata, policyFor } from "@/lib/decisions/store";
import { defaults, type Policy } from "@/lib/decisions/policy";
import { configureDecisions, editDecision } from "@/app/decision-actions";
import { GET as revision } from "@/app/api/inbox/revision/route";
import { inboxRevision } from "@/lib/revision";
import { manage } from "@/lib/teams";

const { identity, decide } = vi.hoisted(() => ({
  identity: vi.fn<() => Awaited<ReturnType<typeof addMember>>>(),
  decide: vi.fn<() => Promise<unknown>>(),
}));
vi.mock("@/lib/session", () => ({ identity, requireIdentity: identity }));
vi.mock("eve/ai", () => ({ decide }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn<() => void>() }));

async function setup() {
  const tenant = await createTenant();
  const team = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Sales" }),
  );
  const owner = await addMember(tenant, team, randomUUID(), true);
  identity.mockReturnValue(owner);

  const topic = randomUUID();
  const config: Policy = {
    ...defaults,
    topic: "automatic",
    priority: "suggest",
    team: "automatic",
    tags: [
      {
        id: topic,
        name: "Cards",
        color: "#123456",
        criteria: "Gift cards",
        archived: false,
        team,
      },
    ],
    routes: [{ id: team, remit: "Gift card sales" }],
  };

  const mail = {
    id: randomUUID(),
    messageId: "<initial@example.org>",
    parent: null,
    sender: "customer@example.org",
    recipient: "support@example.org",
    subject: "Voucher",
    text: "Can I buy a gift card?",
    createdAt: new Date().toISOString(),
  };

  const { version } = await configureDecisions(config, null);
  await saveIncoming(tenant, mail);
  const [first] = await scoped(tenant, (tx) => tx.select().from(messages));
  const read = () => scoped(tenant, (tx) => metadata(tx, first.thread));
  const run = () => checkConversation(tenant, first.thread, first.id);

  return {
    tenant,
    owner,
    team,
    topic,
    config,
    mail,
    first,
    version,
    read,
    run,
  };
}

const answers = { topic: { choice: "tag0" }, priority: { choice: "high" } };

test("first mail is classified once and suggestions and overrides reach the polling digest", async () => {
  const { tenant, team, topic, mail, first, read, run } = await setup();
  const retry = await saveIncoming(tenant, mail);
  expect(retry?.assessment).toEqual({ thread: first.thread, source: first.id });

  decide.mockResolvedValueOnce({ answers });
  await Promise.all([run(), run()]);
  expect(decide).toHaveBeenCalledOnce();
  const initial = await read();
  expect(initial.data.topic?.value).toBe(topic);
  expect(initial.data.team).toEqual({ value: team, by: "rule" });
  expect(initial.data.priority?.suggestion?.value).toBe("high");

  const snapshot = await scoped(tenant, (tx) => catalog(tx, team));
  expect(await (await revision()).text()).toBe(
    inboxRevision([first], [], [], snapshot),
  );

  const edit = {
    thread: first.thread,
    version: initial.version,
    field: "priority",
    value: null,
  };
  expect(await editDecision({ ...edit, action: "accept" })).toBe(true);
  expect(await editDecision({ ...edit, action: "reset" })).toBe(false);

  const accepted = await read();
  expect(accepted.data.priority).toEqual({ value: "high", by: "manual" });
  expect(
    await editDecision({ ...edit, version: accepted.version, action: "reset" }),
  ).toBe(true);
  expect((await read()).data.priority).toBeUndefined();
});

test("settings require ownership and cannot point to other workspaces", async () => {
  const { config, owner, first, version } = await setup();
  const other = await setup();
  identity.mockReturnValue({ ...owner, owner: false });
  await expect(configureDecisions(config, null)).rejects.toThrow("Forbidden");
  identity.mockReturnValue(owner);

  expect(await configureDecisions(config, null)).toHaveProperty("error");
  expect(await configureDecisions(other.config, version!)).toHaveProperty(
    "error",
  );
  expect(
    await configureDecisions({ ...config, zone: "Invalid" }, version!),
  ).toHaveProperty("error");
  const edit = {
    thread: first.thread,
    field: "team",
    version: null,
    value: other.team,
    action: "set",
  };
  await expect(editDecision(edit)).rejects.toThrow("Invalid selection");
  await expect(
    editDecision({ ...edit, thread: other.first.thread }),
  ).rejects.toThrow("Unknown thread");
});

test("manual changes during inference take precedence", async () => {
  const { first, read, run } = await setup();
  decide.mockImplementationOnce(async () => {
    await editDecision({
      thread: first.thread,
      field: "topic",
      action: "set",
      version: null,
      value: null,
    });
    return { answers };
  });
  await run();
  expect((await read()).data.topic).toEqual({ by: "manual", value: null });
});

test("configuration changes invalidate work and late mail cannot trigger settlement", async () => {
  const { tenant, config, mail, first, version, run } = await setup();
  await configureDecisions({ ...config, priority: "off" }, version!);
  await run();
  const late = await saveIncoming(tenant, {
    ...mail,
    parent: mail.messageId,
    id: randomUUID(),
    messageId: "<late@example.org>",
    createdAt: new Date(0).toISOString(),
  });
  await checkConversation(tenant, first.thread, late!.assessment!.source);
  expect(decide).not.toHaveBeenCalled();
});

test("removing the last member releases assignments and retires mappings", async () => {
  const { tenant, owner, first, read, run, config, version } = await setup();
  const team = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Bookings" }),
  );
  const agent = await addMember(tenant, team, randomUUID());
  decide.mockResolvedValueOnce({ answers });
  await run();
  const prior = await read();
  await editDecision({
    thread: first.thread,
    version: prior.version,
    field: "priority",
    action: "dismiss",
    value: null,
  });
  expect((await read()).data.priority).toBeUndefined();
  await editDecision({
    thread: first.thread,
    version: (await read()).version,
    field: "team",
    action: "set",
    value: team,
  });

  await configureDecisions(
    {
      ...config,
      routes: [{ id: team, remit: "Bookings" }],
      tags: [{ ...config.tags[0], team }],
    },
    version!,
  );
  await manage(tenant, owner.userId, { kind: "remove", member: agent.userId });
  expect((await read()).data.team).toBeUndefined();
  expect((await scoped(tenant, policyFor)).config.tags[0].team).toBeNull();
});
