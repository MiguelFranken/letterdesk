import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { Client } from "pg";
import { expect, inject, test, vi } from "vitest";

import { readMemory } from "@/lib/agent/memory";
import { queueReply } from "@/lib/api/commands";
import { receiver } from "@/lib/channels/ingress";
import { destination } from "@/lib/channels/instagram";
import { db, scoped } from "@/lib/db";
import { ErasureDenied, requestWorkspaceErasure } from "@/lib/erasure/service";
import {
  previewConversation,
  eraseConversation,
  reviewConversation,
} from "@/lib/erasure/support";
import { runErasure } from "@/lib/erasure/worker";
import { saveIncoming } from "@/lib/inbox/events";
import { deliver, receive } from "@/lib/process";
import { seal } from "@/lib/workspace/vault";
import {
  apiReceipts,
  channels,
  decisionHistory,
  decisionJobs,
  draftRuns,
  drafts,
  instagramProfiles,
  instagramRoutes,
  learningContexts,
  messages,
  notes,
  session,
  settlements,
  teams,
  threadDecisions,
} from "@letterdesk/database/schema";

import { addMember, createTenant } from "../support/fixtures";

const mocks = vi.hoisted(() => ({
  list: vi.fn<() => Promise<unknown>>(),
  get: vi.fn<() => Promise<unknown>>(),
  put: vi.fn<() => Promise<unknown>>(),
  del: vi.fn<() => Promise<unknown>>(),
  start: vi.fn<() => Promise<unknown>>(),
}));

vi.mock("@vercel/blob", () => mocks);
vi.mock("workflow/api", () => ({ start: mocks.start }));

async function fixture() {
  const tenant = await createTenant();
  const team = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Synthetic" }),
  );

  const { userId } = await addMember(tenant, team, randomUUID(), true);
  const token = randomUUID();
  await db()
    .insert(session)
    .values({
      id: randomUUID(),
      userId,
      token,
      expiresAt: new Date(Date.now() + 60_000),
    });

  const direct = {
    sender: "instagram:23",
    recipient: "instagram:54",
    providerId: "instagram:54:test",
    subject: "Instagram",
    body: "Synthetic DM",
    id: randomUUID(),
    thread: randomUUID(),
    tenantId: tenant,
  };

  const profile = {
    tenantId: tenant,
    accountId: "54",
    sender: direct.sender,
    username: "Synthetic",
  };

  const shared = { tenantId: tenant, thread: direct.thread };
  const source = { ...shared, source: direct.id };
  await scoped(tenant, async (tx) => {
    await tx.insert(messages).values([
      { ...direct, status: "received" },
      {
        tenantId: tenant,
        sender: "sender@example.org",
        recipient: "recipient@example.org",
        subject: "Email",
        providerId: randomUUID(),
        body: "Synthetic email",
        status: "received",
        thread: randomUUID(),
      },
    ]);

    await tx.insert(instagramProfiles).values(profile);
    await tx
      .insert(notes)
      .values({ ...shared, author: userId, body: "Synthetic" });

    await tx.insert(decisionJobs).values({ ...source, status: "queued" });
    await tx
      .insert(decisionHistory)
      .values({ ...source, actor: userId, detail: {} });

    await tx.insert(threadDecisions).values({ ...shared, data: {} });
    await tx.insert(settlements).values({ ...shared, receivedDigest: "test" });
    await tx
      .insert(drafts)
      .values({ ...source, teamId: team, body: "Synthetic" });

    await tx.insert(draftRuns).values({
      ...source,
      teamId: team,
      settingsId: randomUUID(),
      version: randomUUID(),
    });

    await tx.insert(apiReceipts).values({
      tenantId: tenant,
      actor: userId,
      requestId: randomUUID(),
      fingerprint: "test",
      result: { id: direct.id },
    });
  });

  return {
    tenant,
    team,
    direct,
    profile,
    owner: { tenant, user: userId, session: token },
  };
}

async function administrator() {
  const client = new Client({
    connectionString: inject("postgres").DATABASE_URL,
  });

  await client.connect();

  return client;
}

test("support must preview one exact thread and review all memory before closing", async () => {
  const { tenant, team, direct, profile } = await fixture();
  const second = await fixture();
  const client = await administrator();
  const { thread } = direct;
  try {
    await client.query(`
      create role test_erasure_operator nologin noinherit;
      grant usage on schema public to test_erasure_operator;
      grant execute on function public.preview_conversation_erasure,
        public.erase_conversation, public.review_conversation_erasure
        to test_erasure_operator;
      set role test_erasure_operator
    `);

    await expect(
      client.query("select * from public.erasure_requests"),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      client.query("select public.remove_workspace($1)", [tenant]),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      db().$client.query("select public.erase_conversation($1,$2,'x')", [
        tenant,
        thread,
      ]),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      previewConversation(client, second.tenant, thread),
    ).rejects.toThrow(/Invalid input/);

    const preview = await previewConversation(client, tenant, thread);
    expect(preview).toMatchObject({ messages: 1, notes: 1, drafts: 1 });
    await expect(
      eraseConversation(client, tenant, thread, "stale"),
    ).rejects.toThrow("Preview changed");

    const id = await eraseConversation(
      client,
      tenant,
      thread,
      preview.revision,
    );

    const remaining = await scoped(tenant, (tx) => tx.select().from(messages));
    expect(remaining.map((row) => row.subject)).toEqual(["Email"]);
    expect(
      await scoped(second.tenant, (tx) => tx.select().from(messages)),
    ).toHaveLength(2);

    await expect(
      saveIncoming(tenant, {
        id: direct.providerId,
        sender: direct.sender,
        recipient: direct.recipient,
        subject: "Replayed",
        text: "Replayed",
        parent: null,
        messageId: null,
        createdAt: new Date().toISOString(),
      }),
    ).resolves.toBeUndefined();

    await expect(
      scoped(tenant, (tx) =>
        tx
          .insert(notes)
          .values({ tenantId: tenant, thread, author: "stale", body: "stale" }),
      ),
    ).rejects.toThrow("Workspace query failed");

    await scoped(tenant, (tx) => tx.insert(instagramProfiles).values(profile));
    expect(
      await scoped(tenant, (tx) => tx.select().from(instagramProfiles)),
    ).toEqual([]);

    expect(await scoped(tenant, (tx) => tx.select().from(apiReceipts))).toEqual(
      [],
    );

    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "mock");
    const pathname = "memory/v1/" + tenant + "/" + team + ".json";
    const current = { blobs: [{ pathname, etag: "one" }], hasMore: false };
    mocks.list.mockResolvedValue(current);
    await expect(readMemory(tenant, team)).rejects.toThrow(
      "Memory unavailable",
    );

    await expect(reviewConversation(client, tenant, id, [])).rejects.toThrow(
      "review incomplete",
    );

    mocks.get.mockResolvedValue({
      statusCode: 200,
      stream: JSON.stringify({ text: "Keep\nRemove", recent: [direct.id] }),
      blob: { etag: "one" },
    });

    mocks.put.mockResolvedValue({ etag: "two" });
    mocks.list.mockResolvedValueOnce(current).mockResolvedValue({
      blobs: [{ pathname, etag: "two" }],
      hasMore: false,
    });

    await reviewConversation(client, tenant, id, [
      { team, revision: "one", text: "Keep" },
    ]);

    expect(mocks.put).toHaveBeenCalledWith(
      pathname,
      JSON.stringify({ text: "Keep", recent: [] }),
      expect.objectContaining({ ifMatch: "one" }),
    );
  } finally {
    await client.end();
  }
});

test("workspace fence survives queue and Blob failure, retries skip subscriptions and preserve the ledger", async () => {
  const { tenant, team, owner } = await fixture();
  const second = await fixture();
  const client = await administrator();
  vi.stubEnv("META_APP_ID", "1234");
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "mock");
  const remote = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce(
      Response.json({
        data: [{ id: "1234", subscribed_fields: ["messages"] }],
      }),
    )
    .mockResolvedValue(Response.json({ success: true }));

  vi.stubGlobal("fetch", remote);
  try {
    await scoped(tenant, async (tx) => {
      await tx.insert(channels).values([
        { tenantId: tenant, kind: "resend", enabled: true, config: "opaque" },
        {
          tenantId: tenant,
          kind: "instagram",
          enabled: true,
          config: seal(tenant, "instagram", {
            accountId: "54",
            username: "test",
            accessToken: randomUUID(),
          }),
        },
      ]);

      await tx
        .insert(instagramRoutes)
        .values({ accountId: "54", tenantId: tenant });
    });

    await expect(
      requestWorkspaceErasure({ ...owner, session: second.owner.session }),
    ).rejects.toBeInstanceOf(ErasureDenied);

    mocks.start.mockRejectedValueOnce(Error());
    const { id, queued } = await requestWorkspaceErasure(owner);
    expect(queued).toBe(false);
    expect(mocks.start).toHaveBeenCalledWith(expect.any(Function), [
      tenant,
      id,
    ]);

    await expect(
      scoped(tenant, (tx) => tx.select().from(messages)),
    ).rejects.toThrow("Workspace unavailable");

    expect(await destination("54")).toBeUndefined();
    const request = new Request("https://example.org/hook?workspace=" + tenant);
    expect(await receiver(request, "webhook")).toBeNull();
    const channelsLeft = await client.query(
      "select from channels where tenant_id=$1 and enabled",
      [tenant],
    );

    expect(channelsLeft.rowCount).toBe(0);
    await expect(runErasure(tenant, id)).rejects.toThrow("incomplete");
    const subscription = await client.query(
      "select status, reason from erasure_requests where id=$1",
      [id],
    );

    expect(subscription.rows).toEqual([
      { status: "failed", reason: "subscription_failed" },
    ]);

    expect(mocks.list).not.toHaveBeenCalled();

    const pathname = "memory/v1/" + tenant + "/" + team + ".json";
    mocks.list
      .mockResolvedValueOnce({ blobs: [{ pathname }], hasMore: false })
      .mockResolvedValueOnce({ blobs: [{ pathname }], hasMore: false })
      .mockResolvedValue({ blobs: [], hasMore: false });

    mocks.del
      .mockRejectedValueOnce(Error("offline"))
      .mockResolvedValue(undefined);

    await expect(runErasure(tenant, id)).rejects.toThrow("incomplete");
    const state = await client.query(
      "select status, reason from erasure_requests where id=$1",
      [id],
    );

    expect(state.rows).toEqual([{ status: "failed", reason: "blob_failed" }]);
    await runErasure(tenant, id);
    await runErasure(tenant, id);
    expect(remote).toHaveBeenCalledTimes(3);
    expect(remote).toHaveBeenLastCalledWith(
      "https://graph.facebook.com/v25.0/54/subscribed_apps",
      expect.objectContaining({ method: "DELETE" }),
    );

    expect(mocks.del).toHaveBeenCalledTimes(2);
    expect(mocks.del).toHaveBeenCalledWith([pathname], expect.any(Object));
    expect(
      await scoped(second.tenant, (tx) => tx.select().from(messages)),
    ).toHaveLength(2);

    for (const statement of [
      "select from tenants where id=$1",
      "select from audit_salts where tenant_id=$1",
      "select from workspace_messages where tenant_id=$1",
      "select from membership where tenant_id=$1",
    ]) {
      expect((await client.query(statement, [tenant])).rowCount).toBe(0);
    }

    const audit = await client.query<{ action: string }>(
      "select action from security_audit_events where correlation_id=$1 order by occurred_at",
      [id],
    );

    expect(audit.rows.map((row) => row.action)).toEqual([
      "erasure.requested",
      "erasure.failed",
      "erasure.retry",
      "erasure.failed",
      "erasure.retry",
      "erasure.failed",
      "erasure.retry",
      "erasure.completed",
    ]);
  } finally {
    await client.end();
  }
});

test("late Resend work cannot dispatch, learn, or restore a reviewed conversation", async () => {
  const { tenant, team } = await fixture();
  const client = await administrator();
  const marker = "synthetic-" + randomUUID();
  const warning = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const remote = vi.fn<typeof fetch>();
  vi.stubGlobal("fetch", remote);
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "mock");
  try {
    const [email] = await scoped(tenant, (tx) =>
      tx.select().from(messages).where(eq(messages.subject, "Email")),
    );

    const version = randomUUID();
    await scoped(tenant, (tx) =>
      tx.insert(channels).values({
        tenantId: tenant,
        kind: "resend",
        enabled: true,
        version,
        config: seal(tenant, "resend", {
          address: email.recipient,
          apiKey: "re_" + marker,
          mode: "manual",
          secret: "",
        }),
      }),
    );

    const id = randomUUID();
    await queueReply(tenant, email.thread, id, marker, email.id, {
      team,
      draft: marker,
    });

    expect(mocks.start).toHaveBeenCalledWith(deliver, [tenant, version, id]);
    const preview = await previewConversation(client, tenant, email.thread);
    expect(preview.messages).toBe(2);
    await eraseConversation(client, tenant, email.thread, preview.revision);
    await deliver(tenant, version, id);
    expect.assert(email.providerId);
    await receive(tenant, version, email.providerId);
    expect(remote).not.toHaveBeenCalled();
    expect(
      await scoped(tenant, (tx) => tx.select().from(learningContexts)),
    ).toEqual([]);

    expect(
      await scoped(tenant, (tx) => tx.select().from(messages)),
    ).toHaveLength(1);

    expect(JSON.stringify(warning.mock.calls)).not.toContain(marker);
  } finally {
    await client.end();
  }
});
