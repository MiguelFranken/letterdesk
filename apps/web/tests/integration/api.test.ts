import { createRouterClient } from "@orpc/server";
import { privateRouter } from "@/lib/api/inbox";
import { saveChannel } from "@/lib/channels/resend";
import { start } from "workflow/api";
import { randomUUID } from "node:crypto";
import { expect, vi, test } from "vitest";
import { createTenant, addMember } from "./fixtures";
import { scoped } from "@/lib/db";
import { apiKeys, teams, messages } from "@/db/schema";
import { tokenHash } from "@/lib/session";
import { GET as rest } from "@/app/api/v1/[[...rest]]/route";
import { direct } from "@/lib/api/router";
import { scopes } from "@letterdesk/api-contract";
vi.mock("workflow/api", () => ({ start: vi.fn<() => void>() }));
test("developer API exposes scoped thread summaries and idempotent draft creation", async () => {
  const origin = "http://localhost:3000";
  vi.stubEnv("BETTER_AUTH_URL", origin);
  const tenant = await createTenant(),
    team = randomUUID(),
    userId = randomUUID(),
    secret = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Team" }),
  );
  await addMember(tenant, team, userId, true);
  const thread = randomUUID(),
    sourceId = randomUUID();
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
      expires: new Date(Date.now() + 60000),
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
  expect(page.items[0]).not.toHaveProperty("starter");
  const mobile = direct({ tenant, team, actor: "web:" + userId, scopes });
  expect((await mobile.threads.list({})).items[0].starter).toBe(
    "sender@example.org",
  );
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
  }))
    form.set(k, v);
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
