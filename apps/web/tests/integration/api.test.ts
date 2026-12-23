import { randomUUID } from "node:crypto";

import { createRouterClient } from "@orpc/server";
import { expect, vi, test } from "vitest";
import { start } from "workflow/api";

import { GET as rest } from "@/app/api/v1/[[...rest]]/route";
import { privateRouter } from "@/lib/api/inbox";
import { direct } from "@/lib/api/router";
import { saveChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { tokenHash } from "@/lib/workspace/session";
import { scopes } from "@letterdesk/api-contract";
import { apiKeys, teams, messages } from "@letterdesk/database/schema";

import { createTenant, addMember } from "./support/fixtures";

vi.mock("workflow/api", () => ({ start: vi.fn<() => void>() }));

test("developer API exposes scoped thread summaries and idempotent draft creation", async () => {
  const origin = "http://localhost:3000";
  vi.stubEnv("BETTER_AUTH_URL", origin);
  const tenant = await createTenant();
  const team = randomUUID();
  const userId = randomUUID();
  const secret = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Team" }),
  );

  await addMember(tenant, team, userId, true);
  const thread = randomUUID();
  const sourceId = randomUUID();
  await scoped(tenant, async (tx) => {
    await tx.insert(messages).values({
      tenantId: tenant,
      id: sourceId,
      thread,
      subject: "Question",
      body: "Private",
      sender: "sender@example.org",
      recipient: "box@example.org",
      status: "received",
    });

    await tx.insert(apiKeys).values({
      tenantId: tenant,
      userId,
      teamId: team,
      hash: tokenHash(secret),
      expires: new Date(Date.now() + 60_000),
      scopes: ["threads:read", "drafts:write"],
      name: "test",
    });
  });

  const call = (path: string, body?: object, key: string = secret) =>
    rest(
      new Request(origin + "/api/v1/" + path, {
        method: body ? "POST" : "GET",
        headers: {
          authorization: "Bearer " + key,
          "content-type": "application/json",
        },
        body: JSON.stringify(body),
      }),
    );

  const spec = await (await call("openapi.json", undefined, "")).json();
  expect(Object.keys(spec.paths)).toHaveLength(6);
  expect((await call("docs", undefined, "")).status).toBe(200);
  expect((await call("threads", undefined, "wrong")).status).toBe(401);
  const page = await (await call("threads?needsReply=true&limit=2")).json();
  expect(page.items).toMatchObject([{ id: thread, needsReply: true }]);
  expect(JSON.stringify(page)).not.toContain("Private");
  expect((await call("threads/" + thread + "/messages")).status).toBe(403);
  const client = direct({ tenant, team, actor: "test", scopes });
  expect(await client.threads.list({})).toEqual(page);
  expect((await client.messages.list({ threadId: thread })).items[0].body).toBe(
    "Private",
  );

  const input = { sourceId, text: "A draft", requestId: randomUUID() };
  const save = (text = input.text) =>
    call("threads/" + thread + "/drafts", { ...input, text });

  const [one, two] = await Promise.all([save(), save()]);
  expect(one.status).toBe(201);
  expect(await one.json()).toEqual(await two.json());
  expect((await save("different")).status).toBe(409);
  const { receivedDigest } = await client.threads.get({ threadId: thread });
  await client.threads.setSettled({
    threadId: thread,
    receivedDigest,
    settled: true,
  });

  expect((await client.threads.list({ needsReply: true })).items).toHaveLength(
    0,
  );

  const snapshot = await createRouterClient(privateRouter, {
    context: { who: { tenant, team, actor: "web", scopes: [] } },
  }).inbox();

  expect(snapshot.messages).toHaveLength(1);
  expect(snapshot.suggestions).toHaveLength(1);
  expect(snapshot.settledIds).toEqual([thread]);
  const form = new FormData();
  for (const [k, v] of Object.entries({
    address: "box@example.org",
    secret: randomUUID(),
    apiKey: "re_" + randomUUID(),
    mode: "bridge",
    enabled: "on",
  })) {
    form.set(k, v);
  }

  expect(await saveChannel(tenant, form)).toBe(true);
  const reply = {
    threadId: thread,
    sourceId,
    text: "Response",
    requestId: randomUUID(),
  };

  const delivered = await client.messages.reply(reply);
  expect(await client.messages.reply(reply)).toEqual(delivered);
  expect(start).toHaveBeenCalledTimes(1);
  const first = await client.messages.list({ threadId: thread, limit: 1 });
  expect(first.nextCursor).toBeTruthy();
  const second = await client.messages.list({
    threadId: thread,
    cursor: first.nextCursor!,
  });

  expect(second.items[0].id).toBe(sourceId);
});

test("preview docs use the deployment origin without any production credentials", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("VERCEL_URL", "preview.example.org");
  vi.stubEnv("BETTER_AUTH_URL", undefined);
  try {
    const spec = await rest(
      new Request("https://preview.example.org/api/v1/openapi.json"),
    );

    expect((await spec.json()).servers).toEqual([
      { url: "https://preview.example.org/api/v1" },
    ]);
  } finally {
    vi.unstubAllEnvs();
  }
});

test("pagination preserves tied timestamps, partial Unicode bodies and false filters", async () => {
  const tenant = await createTenant();
  const client = direct({
    tenant,
    team: randomUUID(),
    actor: "reader",
    scopes,
  });

  const first = randomUUID();
  const second = randomUUID();
  const base = {
    sender: "guest@example.org",
    recipient: "team@example.org",
    tenantId: tenant,
    status: "received" as const,
    subject: "Question",
    created_at: new Date("2026-01-01T10:00:00Z"),
  };

  await scoped(tenant, (tx) =>
    tx.insert(messages).values([
      { ...base, thread: first, body: "🌊".repeat(12_000) + "end" },
      { ...base, thread: second, body: "Hello" },
    ]),
  );

  const page = await client.threads.list({ limit: 1, state: "open" });
  const next = await client.threads.list({
    limit: 1,
    cursor: page.nextCursor!,
  });

  expect(next.nextCursor).toBeNull();
  expect(new Set([page.items[0].id, next.items[0].id])).toEqual(
    new Set([first, second]),
  );

  expect((await client.threads.list({ needsReply: false })).items).toEqual([]);

  const start = await client.messages.list({ threadId: first });
  expect(start.items[0].truncated).toBe(true);
  const end = await client.messages.list({
    threadId: first,
    cursor: start.nextCursor!,
  });

  expect(end.items[0]).toMatchObject({
    body: "end",
    offset: 12_000,
    truncated: false,
  });

  expect(end.nextCursor).toBeNull();
  await expect(
    client.threads.list({ cursor: "invalid" }),
  ).rejects.toMatchObject({ code: "BAD_REQUEST" });
});
