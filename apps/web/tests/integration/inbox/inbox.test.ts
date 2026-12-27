import { randomUUID, createHmac } from "node:crypto";

import { expect, vi, test } from "vitest";

import {
  addNote,
  setSettled,
  reply,
  cancelAutoSettlement,
} from "@/actions/inbox";
import {
  configure,
  deleteResendChannel,
  renameChannel,
  saveResendSignature,
  sync,
} from "@/actions/settings/channels";
import { GET } from "@/app/api/inbox/revision/route";
import { POST } from "@/app/api/webhooks/bridge/route";
import { history } from "@/lib/api/reads";
import { active, readChannel, saveChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { conversationPage } from "@/lib/inbox/pages";
import { inboxSnapshot } from "@/lib/inbox/snapshot";
import {
  teams,
  decisionJobs,
  messages,
  notes,
  settlements,
} from "@letterdesk/database/schema";

import { addMember, signedIn, createTenant } from "../support/fixtures";

const { session, start } = vi.hoisted(() => ({
  session:
    vi.fn<
      () => { tenant: string; team?: string; owner?: boolean; name?: string }
    >(),
  start: vi.fn<(workflow: unknown, args: Array<string>) => Promise<void>>(),
}));

vi.mock("@/lib/workspace/session", () => ({
  identity: session,
  requireIdentity: session,
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn<(path: string) => void>(),
}));

vi.mock("workflow/api", () => ({ start }));

async function channelMember(tenant: string, owner: boolean) {
  await scoped(tenant, (tx) =>
    tx
      .insert(teams)
      .values({ tenantId: tenant, id: tenant, name: "Team" })
      .onConflictDoNothing(),
  );

  return signedIn(await addMember(tenant, tenant, randomUUID(), owner));
}

async function mailbox() {
  vi.stubEnv("BETTER_AUTH_URL", "https://example.org");
  const tenant = await createTenant();
  const form = new FormData();
  const secret = randomUUID();
  const address = "support@example.org";
  for (const [key, value] of Object.entries({
    address,
    secret,
    apiKey: "re_" + randomUUID(),
    mode: "bridge",
    enabled: "on",
  })) {
    form.set(key, value);
  }

  expect(await saveChannel(tenant, form)).toBe(true);
  const event = {
    id: randomUUID(),
    sender: "person@example.org",
    recipient: address,
    subject: "Question",
    text: "Hello",
    messageId: "<first@example.org>",
    parent: null,
    createdAt: new Date().toISOString(),
  };

  async function post(extra: Record<string, string> = {}, target = tenant) {
    const body = JSON.stringify({ ...event, ...extra });
    const time = Date.now().toString();
    const signature = createHmac("sha256", secret)
      .update(time + "." + body)
      .digest("hex");

    const res = await POST(
      new Request(
        "https://example.org/api/webhooks/bridge?workspace=" + target,
        {
          method: "POST",
          body,
          headers: { "x-bridge-time": time, "x-bridge-signature": signature },
        },
      ),
    );

    return res.status;
  }

  const rows = () => scoped(tenant, (tx) => tx.select().from(messages));

  return { tenant, post, rows, form };
}

test("concurrent retries deduplicate per tenant and signatures cannot cross workspaces", async () => {
  const a = await mailbox();
  const b = await mailbox();
  const id = randomUUID();
  expect(
    await Promise.all([a.post({ id }), a.post({ id }), b.post({ id })]),
  ).toEqual([204, 204, 204]);

  expect(await a.post({}, b.tenant)).toBe(401);
  expect(await a.rows()).toHaveLength(1);
  expect(await b.rows()).toHaveLength(1);
});

test("notes and settlement advance the inbox revision, late replies reopen only the right thread", async () => {
  const { tenant, post, rows } = await mailbox();
  session.mockReturnValue({ tenant, name: "Alex", team: tenant });
  const before = await (await GET()).text();
  expect(await post()).toBe(204);
  const [first] = await rows();
  const snapshot = {
    thread: first.thread,
    received: [first.id],
    settled: true,
  };

  expect(await setSettled(snapshot)).toBe(true);
  await addNote({ thread: first.thread, body: "Private handoff" });
  const [note] = await scoped(tenant, (tx) => tx.select().from(notes));
  expect(note.author).toBe("Alex");
  const who = { tenant, team: tenant };
  const version = await (await GET()).text();
  expect(version).not.toBe(before);
  expect(version).toBe(
    (await inboxSnapshot({ tenant, team: tenant })).revision,
  );

  expect((await inboxSnapshot(who)).settledIds).toEqual([first.thread]);
  const followUp = {
    parent: "<first@example.org>",
    id: randomUUID(),
    messageId: "<next@example.org>",
  };

  await post(followUp);
  expect(await setSettled(snapshot)).toBe(false);
  expect((await inboxSnapshot(who)).settledIds).toEqual([]);

  await post({ ...followUp, id: randomUUID(), sender: "other@example.org" });
  expect((await rows()).filter((m) => m.thread === first.thread)).toHaveLength(
    2,
  );

  expect(new Set((await rows()).map((m) => m.thread)).size).toBe(2);
});

test("stale channel edits fail and disabled channels cannot receive", async () => {
  const { tenant, post, form } = await mailbox();
  const saved = await active(tenant);
  expect(await saveChannel(tenant, form)).toBe(false);
  form.set("version", saved.version);
  form.delete("enabled");
  form.delete("apiKey");
  expect(await saveChannel(tenant, form)).toBe(true);
  await expect(active(tenant)).rejects.toThrow("unavailable");
  expect(await post()).toBe(404);
});

test("a failed workflow enqueue records one failed reply, even after a duplicate submit", async () => {
  const { tenant, post, rows } = await mailbox();
  await post();
  const [parent] = await rows();
  session.mockReturnValue({ tenant, team: tenant });
  start.mockRejectedValueOnce(Error("offline"));
  const id = randomUUID();
  await reply(parent.thread, "Confirmed", id);
  await reply(parent.thread, "Confirmed", id);
  expect(start).toHaveBeenCalledTimes(1);
  expect(await rows()).toContainEqual(
    expect.objectContaining({ id, status: "failed", recipient: parent.sender }),
  );
});

test("channel names are owner-managed and independent of delivery versions", async () => {
  const { tenant } = await mailbox();
  const other = await mailbox();
  const { version } = await active(tenant);
  session.mockReturnValue(await channelMember(tenant, false));
  await expect(renameChannel("resend", null, "Support")).rejects.toThrow(
    "Forbidden",
  );

  session.mockReturnValue(await channelMember(tenant, true));
  await expect(renameChannel("resend", null, " Support ")).resolves.toBe(
    "Support",
  );

  expect((await active(tenant, version)).displayName).toBe("Support");
  expect((await active(other.tenant)).displayName).toBeNull();
  await expect(renameChannel("resend", null, "Stale")).rejects.toThrow(
    "Channel changed",
  );

  await expect(renameChannel("resend", "Support", "  ")).resolves.toBeNull();
});

test("only owners can delete their current Resend configuration and history survives", async () => {
  const { tenant, post, rows, form } = await mailbox();
  const other = await mailbox();
  const { version } = await active(tenant);
  await post();

  session.mockReturnValue(await channelMember(tenant, false));
  await expect(deleteResendChannel(version)).rejects.toThrow("Forbidden");

  session.mockReturnValue(await channelMember(tenant, true));
  expect(await deleteResendChannel((await active(other.tenant)).version)).toBe(
    false,
  );

  expect(await deleteResendChannel(version)).toBe(true);
  expect(await readChannel(tenant)).toBeNull();
  expect(await rows()).toHaveLength(1);
  expect(await active(other.tenant)).toBeDefined();

  form.set("version", version);
  expect(await configure(form)).toBe(false);
  form.delete("version");
  expect(await configure(form)).toBeTruthy();
  expect(await deleteResendChannel(version)).toBe(false);
  expect(await active(tenant)).toBeDefined();
});

test("Resend signatures are owner-managed and scoped to the mailbox", async () => {
  const { tenant } = await mailbox();
  const other = await mailbox();
  const { version } = await active(tenant);
  const signature = "Regards,\nSupport";
  session.mockReturnValue(await channelMember(tenant, false));
  await expect(saveResendSignature(null, signature)).rejects.toThrow(
    "Forbidden",
  );

  session.mockReturnValue(await channelMember(tenant, true));
  await saveResendSignature(null, signature);
  expect((await active(tenant, version)).signature).toBe(signature);

  expect((await active(other.tenant)).signature).toBeNull();
  await expect(saveResendSignature(null, "stale")).rejects.toThrow(
    "Channel changed",
  );

  await expect(saveResendSignature(signature, "  ")).resolves.toBeNull();
});

test("public history includes the queued signature while inbox bubbles omit it", async () => {
  const { tenant, post, rows } = await mailbox();
  session.mockReturnValue(await channelMember(tenant, true));
  await post();
  const [{ thread }] = await rows();
  const id = randomUUID();
  const signature = "Regards,\nSupport";
  await saveResendSignature(null, signature);
  await reply(thread, "Hello", id);
  await saveResendSignature(signature, "New signature");

  const api = await history(tenant, { threadId: thread });
  const conversation = await conversationPage(tenant, { thread });
  const inbox = await inboxSnapshot({ tenant, team: tenant });
  expect(api.items.find((m) => m.id === id)?.body).toBe(
    "Hello\n\n" + signature,
  );

  expect(conversation.messages.find((m) => m.id === id)?.body).toBe("Hello");
  expect(inbox.messages.find((m) => m.id === id)?.body).toBe("Hello");
  expect(inbox).not.toHaveProperty("signature");
});

test("only owners can reconfigure mail and manual sync queues unseen recipients oldest first", async () => {
  const { tenant, post, form } = await mailbox();
  session.mockReturnValue(await channelMember(tenant, false));
  await expect(configure(form)).rejects.toThrow("Forbidden");
  await expect(sync()).rejects.toThrow("Manual import disabled");
  const existing = randomUUID();
  expect(await post({ id: existing })).toBe(204);
  session.mockReturnValue(await channelMember(tenant, true));
  form.set("version", (await active(tenant)).version);
  form.set("mode", "manual");
  const written = await configure(form);
  const { version } = await active(tenant);
  expect(written).toBe(version);
  const to = ["support@example.org"];
  const oldest = randomUUID();
  const newest = randomUUID();
  vi.stubGlobal(
    "fetch",
    vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        data: [
          { to, id: newest },
          { to, id: randomUUID(), received_for: ["other@example.org"] },
          { to, id: existing },
          { to, id: oldest },
        ],
      }),
    ),
  );

  start.mockClear();
  expect(await sync()).toBe(2);
  expect(start.mock.calls.map((call) => call[1])).toEqual([
    [tenant, version, oldest],
    [tenant, version, newest],
  ]);
});

test("another workspace cannot reply to, annotate or settle a known thread", async () => {
  const a = await mailbox();
  const b = await mailbox();
  await a.post();
  const [{ id, thread }] = await a.rows();
  session.mockReturnValue({ tenant: b.tenant, name: "Visitor" });
  await expect(reply(thread, "Hello", randomUUID())).rejects.toThrow(
    "Unknown thread",
  );

  await expect(addNote({ thread, body: "Handoff" })).rejects.toThrow(
    "Unknown thread",
  );

  expect(await setSettled({ thread, received: [id], settled: true })).toBe(
    false,
  );

  expect(await b.rows()).toEqual([]);
});

import { checkConversation } from "@/lib/check-conversation";
import { processInbox } from "@/lib/process";

const { decision, sleep } = vi.hoisted(() => ({
  decision: vi.fn<() => Promise<unknown>>(),
  sleep: vi.fn<(date: Date) => Promise<void>>(),
}));

vi.mock("eve/ai", () => ({ decide: decision }));
vi.mock("workflow", () => ({ sleep }));

test.each([
  ["yes", "done"],
  ["no", "done"],
  ["cancel", "cancelled"],
  ["new mail", "superseded"],
  ["error", "failed"],
])("automatic settlement handles %s", async (scenario, expectedStatus) => {
  const { tenant, post, rows } = await mailbox();
  session.mockReturnValue({ tenant, team: tenant });
  await post();
  expect(start).not.toHaveBeenCalled();
  const [first] = await rows();
  await scoped(tenant, (tx) =>
    tx.insert(messages).values({
      tenantId: tenant,
      thread: first.thread,
      status: "sent",
      sender: first.recipient,
      recipient: first.sender,
      subject: "Re: Question",
      body: "All done",
      internetId: "<answer@example.org>",
    }),
  );

  const reply = {
    id: randomUUID(),
    parent: "<answer@example.org>",
    messageId: "<thanks@example.org>",
    createdAt: new Date(Date.now() + 1000).toISOString(),
    text: "Danke!",
  };

  await post(reply);
  await post(reply);
  const source = (await rows()).find((m) => m.providerId === reply.id)!;
  expect(start).toHaveBeenCalledWith(processInbox, [
    tenant,
    { assessment: { thread: first.thread, source: source.id }, drafts: [] },
  ]);

  if (scenario === "error") {
    decision.mockRejectedValueOnce(Error("offline"));
  } else {
    decision.mockResolvedValueOnce({
      answers: {
        resolved: {
          type: "boolean",
          probability: scenario === "no" ? 0.2 : 0.98,
        },
        outstanding: { type: "boolean", probability: 0.02 },
      },
    });
  }

  const timed = !["no", "error"].includes(scenario);
  sleep.mockImplementation(async (date) => {
    const pending = await rows();
    expect(pending.find((m) => m.id === source.id)?.autoSettlement).toBe(
      date.toISOString(),
    );

    expect(await (await GET()).text()).toBe(
      (await inboxSnapshot({ tenant, team: tenant })).revision,
    );

    if (scenario === "cancel") {
      await cancelAutoSettlement(source.id, date.toISOString());
    }

    if (scenario === "new mail") {
      await post({ ...reply, id: randomUUID(), text: "Another question?" });
    }
  });

  await checkConversation(tenant, first.thread, source.id);
  expect(decision).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ model: "typesafe-ai/jev" }),
  );

  expect(sleep).toHaveBeenCalledTimes(timed ? 1 : 0);
  expect(
    (await rows()).find((m) => m.id === source.id)?.autoSettlement,
  ).toBeNull();

  const jobs = await scoped(tenant, (tx) => tx.select().from(decisionJobs));
  const job = jobs.find((item) => item.source === source.id);
  expect(job?.status).toBe(expectedStatus);
  const closed = await scoped(tenant, (tx) => tx.select().from(settlements));
  expect(closed).toHaveLength(scenario === "yes" ? 1 : 0);
});

test("bridge redelivery resumes pending decisions after workflow startup fails", async () => {
  const { post, rows, tenant } = await mailbox();
  expect(await post()).toBe(204);
  const followUp = {
    id: randomUUID(),
    parent: "<first@example.org>",
    messageId: "<again@example.org>",
  };

  start.mockRejectedValueOnce(Error("Unavailable"));
  expect(await post(followUp)).toBe(503);
  expect(await post(followUp)).toBe(204);
  expect(await rows()).toHaveLength(2);
  const jobs = await scoped(tenant, (tx) => tx.select().from(decisionJobs));
  expect(jobs).toHaveLength(1);
  const { thread, source } = jobs[0];
  expect(start).toHaveBeenLastCalledWith(processInbox, [
    tenant,
    { assessment: { thread, source }, drafts: [] },
  ]);
});
