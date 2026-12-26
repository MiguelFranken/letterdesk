import { randomUUID } from "node:crypto";

import { expect, test, vi } from "vitest";

import { configureDecisions, editDecision } from "@/actions/decisions";
import { GET as revision } from "@/app/api/inbox/revision/route";
import { checkConversation } from "@/lib/check-conversation";
import { scoped } from "@/lib/db";
import { metadata, saveMetadata } from "@/lib/decisions/store";
import { saveIncoming } from "@/lib/inbox/events";
import { inboxSnapshot } from "@/lib/inbox/snapshot";
import { defaults } from "@letterdesk/database/policy";
import type { Policy } from "@letterdesk/database/policy";
import { messages, teams } from "@letterdesk/database/schema";

import { createTenant, addMember } from "../support/fixtures";

const { identity, decide } = vi.hoisted(() => ({
  identity: vi.fn<() => Awaited<ReturnType<typeof addMember>>>(),
  decide: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@/lib/workspace/session", () => ({
  identity,
  requireIdentity: identity,
}));

vi.mock("eve/ai", () => ({ decide }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn<() => void>() }));

async function setup() {
  vi.stubEnv("BETTER_AUTH_URL", "https://example.org");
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
    tags: [
      {
        id: topic,
        name: "Cards",
        color: "#123456",
        criteria: "Gift cards",
        archived: false,
      },
    ],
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
    topic,
    config,
    mail,
    first,
    version,
    read,
    run,
  };
}

const answers = {
  matches: { type: "boolean", probability: 0.96 },
  priority: { type: "choice", choice: "high" },
};

test("first mail is classified once and suggestions and overrides advance the inbox version", async () => {
  const { tenant, topic, mail, first, read, run } = await setup();
  const retry = await saveIncoming(tenant, mail);
  expect(retry?.assessment).toEqual({ thread: first.thread, source: first.id });

  expect((await inboxSnapshot(identity())).messages[0].decisionPending).toBe(
    true,
  );

  const before = await (await revision()).text();
  decide.mockResolvedValueOnce({ answers });
  await Promise.all([run(), run()]);
  expect(decide).toHaveBeenCalledOnce();
  const initial = await read();
  expect(initial.data.topic?.value).toBe(topic);
  expect(initial.data.priority?.suggestion?.value).toBe("high");

  const snapshot = await inboxSnapshot(identity());
  expect(snapshot.messages[0].decisionPending).toBe(false);
  expect(snapshot.revision).not.toBe(before);
  expect(await (await revision()).text()).toBe(snapshot.revision);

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

test("a failed first assessment clears the pending row in realtime", async () => {
  const { run, read } = await setup();
  const before = await inboxSnapshot(identity());
  decide.mockRejectedValueOnce(new Error("Unavailable"));

  await run();

  const after = await inboxSnapshot(identity());
  expect(after.revision).not.toBe(before.revision);
  expect(after.messages[0].decisionPending).toBe(false);
  expect((await read()).data).toEqual({});
});

test("settings require ownership and cannot point to other workspaces", async () => {
  const { config, owner, first, version } = await setup();
  const other = await setup();
  identity.mockReturnValue({ ...owner, owner: false });
  await expect(configureDecisions(config, null)).rejects.toThrow("Forbidden");
  identity.mockReturnValue(owner);

  expect(await configureDecisions(config, null)).toHaveProperty("error");
  expect(
    await configureDecisions({ ...config, zone: "Invalid" }, version!),
  ).toHaveProperty("error");

  const edit = {
    thread: first.thread,
    field: "topic",
    version: null,
    value: other.topic,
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

test("an unmatched parent creates a conversation and retries recover the same jobs", async () => {
  const { tenant, first, mail } = await setup();
  const orphan = {
    ...mail,
    id: randomUUID(),
    messageId: "<orphan@example.org>",
    parent: "<missing@example.org>",
  };

  const work = await saveIncoming(tenant, orphan);
  expect(work?.assessment?.thread).toBeDefined();
  expect(work?.assessment?.thread).not.toBe(first.thread);
  expect(await saveIncoming(tenant, orphan)).toEqual(work);

  const rows = await scoped(tenant, (tx) => tx.select().from(messages));
  expect(rows).toHaveLength(2);
  expect(rows.every((row) => row.autoSettlement === null)).toBe(true);
});

test("policy cleanup retains explicit clears and leaves untouched versions stable", async () => {
  const { tenant, first, config, version, read } = await setup();
  const other = randomUUID();
  const manual = { value: null, by: "manual" as const };
  const suggestion = { value: "high", by: "ai" as const };
  await scoped(tenant, async (tx) => {
    await saveMetadata(tx, tenant, first.thread, {
      topic: manual,
      priority: { value: "urgent", by: "ai", suggestion },
      settle: { suggestion: { value: "yes", by: "ai" } },
    });

    await saveMetadata(tx, tenant, other, { topic: manual });
  });

  const stable = await scoped(tenant, (tx) => metadata(tx, other));
  const before = await read();
  await configureDecisions({ ...config, priority: "off" }, version!);
  const after = await read();
  expect(after.version).not.toBe(before.version);
  expect(after.data).toEqual({
    topic: manual,
    priority: { value: "urgent", by: "ai" },
  });

  expect(await scoped(tenant, (tx) => metadata(tx, other))).toEqual(stable);
});
