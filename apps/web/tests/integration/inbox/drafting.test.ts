import { randomUUID } from "node:crypto";

import { expect, vi, test } from "vitest";
import { z } from "zod";

import { reviewDraft, confirmDraft, discardDraft } from "@/actions/reviews";
import { saveDraftSettings } from "@/actions/settings/drafting";
import { POST } from "@/app/api/agent-context/route";
import { snapshot } from "@/lib/agent/context";
import * as memory from "@/lib/agent/memory";
import { saveChannel, active } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { prepareDraft } from "@/lib/drafts/session";
import { saveIncoming as storeMail } from "@/lib/inbox/events";
import { inboxSnapshot } from "@/lib/inbox/snapshot";
import { environment } from "@/lib/mcp/credentials";
import { invoke } from "@/lib/mcp/store";
import { runDraft, deliver } from "@/lib/process";
import {
  agentProfiles,
  draftSettings,
  drafts,
  draftRuns,
  teams,
  messages,
  mcpConnectors,
} from "@letterdesk/database/schema";

import { createTenant, addMember } from "../support/fixtures";

async function saveIncoming(...args: Parameters<typeof storeMail>) {
  const work = await storeMail(...args);

  return work?.drafts ?? [];
}

const { session, start, create, cancel, attach, sendFirst, end } = vi.hoisted(
  () => ({
    sendFirst: vi.fn<(message: string, options: unknown) => Promise<unknown>>(),
    end: vi.fn<() => Promise<void>>(async () => {}),
    cancel: vi.fn<() => Promise<void>>(),
    attach: vi.fn<(id: string) => void>(),
    session:
      vi.fn<() => Awaited<ReturnType<typeof addMember>> & { name?: string }>(),
    start: vi.fn<(workflow: unknown, args: Array<string>) => Promise<void>>(),
    create: vi.fn<() => Promise<unknown>>(),
  }),
);

vi.mock("@/lib/workspace/session", () => ({
  requireIdentity: session,
  identity: session,
}));

vi.mock("workflow/api", () => ({ start }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn<() => void>() }));
vi.mock("eve/client", () => ({
  SessionNotActiveError: { is: (error: unknown) => error === "expired" },
  ClientSessionStrandedError: { is: () => false },
  Client: class {
    sessions = {
      create,
      attach(id: string) {
        attach(id);

        return { id, cancel, send: sendFirst, end };
      },
    };
  },
}));

async function setup() {
  vi.stubEnv("BETTER_AUTH_URL", "https://example.org");
  vi.stubEnv("LETTERDESK_EVE_SECRET", randomUUID());
  const tenant = await createTenant();
  const team = randomUUID();
  const [settings] = await scoped(tenant, async (tx) => {
    await tx.insert(teams).values({ tenantId: tenant, id: team, name: "Desk" });

    return tx.select().from(draftSettings);
  });

  const owner = await addMember(tenant, team, randomUUID(), true);
  session.mockReturnValue(owner);
  const address = "support@example.org";
  const form = new FormData();
  for (const [k, v] of Object.entries({
    address,
    mode: "bridge",
    apiKey: "re_" + randomUUID(),
    enabled: "on",
    secret: randomUUID(),
  })) {
    form.set(k, v);
  }

  await saveChannel(tenant, form);
  const mail = {
    id: randomUUID(),
    sender: "person@example.org",
    recipient: address,
    subject: "Pickup",
    createdAt: new Date(Date.now() - 60_000).toISOString(),
    messageId: "<parent@example.org>",
    parent: null,
    text: "When?",
  };

  create.mockResolvedValue({
    session: { id: randomUUID(), end: async () => {} },
    delivery: {
      result: async () => ({ status: "completed", reply: "Wednesday" }),
    },
  });

  const config = {
    id: settings.id,
    version: settings.version,
    enabled: true,
    zone: "UTC",
    connectorIds: [],
    instructions: "",
  };

  return { owner, tenant, team, settings, mail, config };
}

test("a new team gets one draft, edits require a fresh member-bound confirmation and delivery is idempotent", async () => {
  const { tenant, owner, settings, mail, config } = await setup();
  const instructions = "## Follow-up\n\n- **Confirm** the location";
  expect(await saveDraftSettings({ ...config, instructions })).toEqual(
    expect.any(String),
  );

  expect(settings.enabled).toBe(true);
  const [job] = await saveIncoming(tenant, mail);
  expect(await saveIncoming(tenant, mail)).toEqual([job]);
  await Promise.all([runDraft(tenant, job.id), runDraft(tenant, job.id)]);
  expect(create).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledWith({
    message: expect.stringContaining(JSON.stringify(instructions)),
  });

  const [d] = await scoped(tenant, (tx) => tx.select().from(drafts));
  expect(d.body).toBe("Wednesday");
  const lastEditor = async () =>
    (await scoped(tenant, (tx) => tx.select().from(drafts)))[0].editedBy;

  session.mockReturnValue({ ...owner, name: "Alex Smith" });
  const review = await reviewDraft({ ...d, text: d.body });
  expect(await lastEditor()).toBeNull();
  const first = await reviewDraft({
    ...d,
    version: review.version,
    text: "First edit",
  });

  expect(await lastEditor()).toBe("Alex Smith");
  session.mockReturnValue({ ...owner, name: "Casey Jones" });
  const unchanged = await reviewDraft({
    ...d,
    version: first.version,
    text: " First edit ",
  });

  expect(await lastEditor()).toBe("Alex Smith");
  const next = await reviewDraft({
    id: d.id,
    version: unchanged.version,
    text: "Wednesday at 2",
    original: d.body,
  });

  expect(await lastEditor()).toBe("Casey Jones");
  await expect(confirmDraft(first.ticket)).rejects.toThrow("Draft changed");
  session.mockReturnValue({ ...owner, userId: randomUUID() });
  await expect(confirmDraft(next.ticket)).rejects.toThrow(/authenticat/i);
  session.mockReturnValue(owner);
  expect(start).not.toHaveBeenCalled();
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "mock");
  const learn = vi.spyOn(memory, "learn").mockResolvedValue(undefined);
  await confirmDraft(next.ticket);
  await expect(confirmDraft(next.ticket)).rejects.toThrow("Draft changed");
  expect(start).toHaveBeenCalledOnce();
  const send = vi.fn<(url: unknown, init: RequestInit) => Promise<Response>>(
    async (_url: unknown, init: RequestInit) => {
      const body = JSON.parse(z.string().parse(init.body));
      expect(body.text).toBe("Wednesday at 2");
      expect(body.headers["In-Reply-To"]).toBe(mail.messageId);

      return Response.json({ id: randomUUID() });
    },
  );

  vi.stubGlobal("fetch", send);
  const { version } = await active(tenant);
  expect(start.mock.calls[0][1]).toEqual([tenant, version, d.id]);
  expect(learn).not.toHaveBeenCalled();
  await deliver(tenant, version, d.id);
  expect(learn).toHaveBeenCalledWith(
    tenant,
    owner.team,
    d.id,
    "Wednesday at 2",
    d.body,
  );

  await deliver(tenant, version, d.id);
  expect(learn).toHaveBeenCalledOnce();
  expect(send).toHaveBeenCalledOnce();
  expect(await scoped(tenant, (tx) => tx.select().from(drafts))).toEqual([]);
});

test("new mail supersedes older runs and drafts, opt-out and tenant boundaries are respected", async () => {
  const { tenant, mail, config, owner } = await setup();
  const [old] = await saveIncoming(tenant, mail);
  const [job] = await saveIncoming(tenant, {
    ...mail,
    id: randomUUID(),
    messageId: "<second@example.org>",
    parent: mail.messageId,
    createdAt: new Date().toISOString(),
  });

  await runDraft(tenant, old.id);
  expect(create).not.toHaveBeenCalled();
  await runDraft(tenant, job.id);
  const [d] = await scoped(tenant, (tx) => tx.select().from(drafts));
  const other = await setup();
  await expect(discardDraft(d.id, d.version)).rejects.toThrow("Draft changed");
  expect(await saveDraftSettings(config)).toBeNull();
  session.mockReturnValue({ ...owner, owner: false });
  await expect(saveDraftSettings(config)).rejects.toThrow("Forbidden");
  session.mockReturnValue(owner);
  await discardDraft(d.id, d.version);
  expect(await saveDraftSettings({ ...config, enabled: false })).toEqual(
    expect.any(String),
  );

  expect(await saveIncoming(tenant, { ...mail, id: randomUUID() })).toEqual([]);
  expect(other.settings.enabled).toBe(true);
});

test("full thread snapshot and selected read tools are bound to an active run", async () => {
  const { tenant, owner, team, mail, config } = await setup();
  const [a, b] = await scoped(tenant, (tx) =>
    tx
      .insert(mcpConnectors)
      .values(
        ["a", "b"].map((name) => ({
          tenantId: tenant,
          name,
          url: "https://example.org/mcp",
          config: "",
          environment: environment(),
          provider: "connect" as const,
          status: "connected" as const,
          tools: [
            { name: "search", mode: "allow" as const, readOnly: true },
            { name: "modify", mode: "chat" as const, readOnly: false },
            { name: "approve", mode: "ask" as const, readOnly: true },
          ],
        })),
      )
      .returning(),
  );

  await expect(
    saveDraftSettings({ ...config, connectorIds: [randomUUID()] }),
  ).rejects.toThrow("Unknown server");

  expect(await saveDraftSettings({ ...config, connectorIds: [a.id] })).toEqual(
    expect.any(String),
  );

  const [job] = await saveIncoming(tenant, mail);
  const [run] = await scoped(tenant, (tx) =>
    tx.update(draftRuns).set({ status: "running" }).returning(),
  );

  await scoped(tenant, (tx) =>
    tx.insert(messages).values(
      Array.from({ length: 18 }, (_, i) => ({
        tenantId: tenant,
        thread: run.thread,
        subject: "Old",
        status: "sent" as const,
        sender: mail.recipient,
        recipient: mail.sender,
        body: "x".repeat(6100),
        created_at: new Date(i),
      })),
    ),
  );

  const scope = {
    ...owner,
    thread: run.thread,
    run: job.id,
    server: "all",
    expires: Date.now() + 60_000,
  };

  const read = (catalog: boolean, teamId = team) =>
    POST(
      new Request("https://example.org", {
        method: "POST",
        headers: {
          authorization: "Bearer " + process.env.LETTERDESK_EVE_SECRET,
        },
        body: JSON.stringify({
          scope: JSON.stringify({ ...scope, team: teamId }),
          operation: { catalog },
        }),
      }),
    );

  expect((await read(true, randomUUID())).status).toBe(403);
  const rows = z
    .array(z.object({ tools: z.array(z.object({ name: z.string() })) }))
    .parse(await (await read(true)).json());

  expect(rows).toHaveLength(1);
  expect(rows[0].tools.map((t: { name: string }) => t.name)).toEqual([
    "search",
  ]);

  const profile = { facts: "## Hours\n\nWeekdays", voice: "**Brief**" };
  await scoped(tenant, (tx) =>
    tx
      .insert(agentProfiles)
      .values({ tenantId: tenant, teamId: team, ...profile }),
  );

  const data = await (await read(false)).json();
  expect(data.profile).toEqual(profile);
  expect(data.exchange).toHaveLength(19);
  expect(data.exchange[17].awaitingReply).toBe(false);
  expect(data.exchange[18].awaitingReply).toBe(true);
  expect(data.exchange[0].body).toHaveLength(6100);
  await expect(
    invoke(owner, b.id, b.version, undefined, scope),
  ).rejects.toThrow("Forbidden");

  await expect(
    invoke(
      owner,
      a.id,
      a.version,
      { name: "approve", approved: true, args: {} },
      scope,
    ),
  ).rejects.toThrow("Forbidden");

  await expect(
    invoke(
      owner,
      a.id,
      a.version,
      { name: "approve", approved: false, args: {} },
      scope,
    ),
  ).rejects.toThrow("Approval required");

  await expect(
    invoke(
      owner,
      a.id,
      a.version,
      { name: "modify", approved: false, args: {} },
      scope,
    ),
  ).rejects.toThrow("Approval required");

  await scoped(tenant, (tx) =>
    tx.update(draftRuns).set({ status: "completed" }),
  );

  expect((await read(true)).status).toBe(403);
});

test("model failures leave mail intact and record a failed run", async () => {
  const { tenant, mail } = await setup();
  create.mockRejectedValueOnce(Error("offline"));
  const [job] = await saveIncoming(tenant, mail);
  await runDraft(tenant, job.id);
  expect((await inboxSnapshot(session())).progress).toMatchObject([
    { status: "failed" },
  ]);

  expect(
    await scoped(tenant, (tx) => tx.select().from(draftRuns)),
  ).toMatchObject([{ status: "failed" }]);

  expect(
    await scoped(tenant, (tx) => tx.select().from(messages)),
  ).toMatchObject([{ status: "received" }]);
});

test("Instagram bursts interrupt active work and only the complete turn can publish", async () => {
  const { tenant, owner, team, mail } = await setup();
  const incoming = {
    ...mail,
    recipient: "instagram:123",
    sender: "instagram:456",
    messageId: null,
  };

  const [first] = await saveIncoming(tenant, incoming);
  const queued = await inboxSnapshot(owner);
  expect(queued.progress).toMatchObject([{ status: "queued" }]);
  expect(
    (await inboxSnapshot({ tenant, team: randomUUID() })).progress,
  ).toEqual([]);

  const started = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const id = randomUUID();
  create.mockResolvedValueOnce({
    session: { id, end: async () => {} },
    delivery: {
      async result() {
        started.resolve();
        await finish.promise;

        return { status: "completed", reply: "Stale" };
      },
    },
  });

  const previous = runDraft(tenant, first.id);
  await started.promise;
  const running = await inboxSnapshot(owner);
  expect(running.progress).toMatchObject([{ status: "running" }]);
  expect(running.revision).not.toBe(queued.revision);

  const next = {
    ...incoming,
    id: randomUUID(),
    text: "How much?",
    createdAt: new Date().toISOString(),
  };

  const [second] = await saveIncoming(tenant, next);
  expect(attach).toHaveBeenCalledWith(id);
  expect(cancel).toHaveBeenCalledOnce();

  const delayed = {
    ...incoming,
    id: randomUUID(),
    text: "Where?",
    createdAt: new Date(Date.parse(next.createdAt) - 1000).toISOString(),
  };

  const [latest] = await saveIncoming(tenant, delayed);
  expect(await saveIncoming(tenant, delayed)).toEqual([latest]);
  await runDraft(tenant, second.id);
  expect(create).toHaveBeenCalledOnce();

  const combined = await inboxSnapshot(owner);
  const head = combined.messages[0];
  expect(combined.progress).toMatchObject([
    { source: head.id, status: "queued" },
  ]);

  const data = await snapshot(tenant, team, head.thread, true);
  expect(data?.exchange).toMatchObject([
    { body: "When?", awaitingReply: true },
    { body: "Where?", awaitingReply: true },
    { body: "How much?", awaitingReply: true },
  ]);

  await runDraft(tenant, latest.id);
  finish.resolve();
  await previous;
  const done = await inboxSnapshot(owner);
  expect(done.progress).toEqual([]);
  expect(done.suggestions).toMatchObject([
    { source: head.id, body: "Wednesday" },
  ]);

  expect(done.revision).not.toBe(combined.revision);
});

async function directDraft() {
  const { tenant, owner, mail } = await setup();
  const incoming = {
    ...mail,
    recipient: "instagram:123",
    sender: "instagram:456",
    messageId: null,
  };

  const [job] = await saveIncoming(tenant, incoming);

  return { tenant, owner, incoming, job };
}

test("preparation sends no prompt and the suggestion is visible before Eve cleanup finishes", async () => {
  const { tenant, owner, job } = await directDraft();
  const before = await inboxSnapshot(owner);
  create.mockResolvedValueOnce({ session: { id: "idle", end } });
  await prepareDraft(tenant, job.id);
  await prepareDraft(tenant, job.id);
  expect(create).toHaveBeenCalledOnce();
  expect(create.mock.calls[0]).toEqual([{ signal: expect.any(AbortSignal) }]);
  expect(sendFirst).not.toHaveBeenCalled();
  expect((await inboxSnapshot(owner)).revision).toBe(before.revision);

  const cleanup = Promise.withResolvers<void>();
  end.mockReturnValueOnce(cleanup.promise);
  sendFirst.mockResolvedValueOnce({
    result: async () => ({ status: "completed", reply: "Friday" }),
  });

  try {
    await runDraft(tenant, job.id);
    expect(attach).toHaveBeenCalledWith("idle");
    expect(sendFirst).toHaveBeenCalledWith(
      expect.stringContaining("awaitingReply"),
      {
        idempotencyKey: "first",
      },
    );

    expect(end).toHaveBeenCalledOnce();
    expect((await inboxSnapshot(owner)).suggestions).toMatchObject([
      { body: "Friday" },
    ]);
  } finally {
    cleanup.resolve();
  }
});

test("a delayed idle session never holds up a normal draft or replaces it", async () => {
  const { tenant, owner, job } = await directDraft();
  const opening = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  create.mockImplementationOnce(async () => {
    opening.resolve();
    await release.promise;

    return { session: { id: "late", end } };
  });

  const pending = prepareDraft(tenant, job.id);
  await opening.promise;
  await runDraft(tenant, job.id);
  release.resolve();
  await pending;
  expect(end).toHaveBeenCalledOnce();
  expect(sendFirst).not.toHaveBeenCalled();
  expect((await inboxSnapshot(owner)).suggestions).toMatchObject([
    { body: "Wednesday" },
  ]);
});

test("a follow-up retires the idle session without starting the superseded turn", async () => {
  const { tenant, incoming, job } = await directDraft();
  create.mockResolvedValueOnce({ session: { id: "old", end } });
  await prepareDraft(tenant, job.id);
  await saveIncoming(tenant, {
    ...incoming,
    id: randomUUID(),
    createdAt: new Date().toISOString(),
  });

  await runDraft(tenant, job.id);
  expect(attach).toHaveBeenCalledWith("old");
  expect(end).toHaveBeenCalledOnce();
  expect(sendFirst).not.toHaveBeenCalled();
  expect(create).toHaveBeenCalledOnce();
});

async function failedAdmission(failure: string) {
  const { tenant, owner, job } = await directDraft();
  create.mockResolvedValueOnce({ session: { id: "idle", end } });
  await prepareDraft(tenant, job.id);
  sendFirst.mockRejectedValueOnce(failure);
  await runDraft(tenant, job.id);

  return inboxSnapshot(owner);
}

test("an expired session falls back to one fresh turn", async () => {
  const result = await failedAdmission("expired");
  expect(create).toHaveBeenCalledTimes(2);
  expect(result.suggestions).toMatchObject([{ body: "Wednesday" }]);
});

test("ambiguous admission never repeats a potentially accepted turn", async () => {
  const result = await failedAdmission("ambiguous");
  expect(create).toHaveBeenCalledOnce();
  expect(result.progress).toMatchObject([{ status: "failed" }]);
});
