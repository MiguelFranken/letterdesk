import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { promisify } from "node:util";

import { createRouterClient } from "@orpc/server";
import { QueryClient } from "@tanstack/react-query";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { afterAll, expect, test, vi } from "vitest";
import { WebSocket } from "ws";

import { GET } from "@/app/api/ws/route";
import { privateRouter } from "@/lib/api/inbox";
import { db, scoped } from "@/lib/db";
import { inboxOptions } from "@/lib/inbox/queries";
import { receivedDigest } from "@/lib/inbox/received-digest";
import { publisher, streamKey, topic } from "@/lib/realtime/redis";
import { retryNotifications } from "@/lib/realtime/retry";
import { auth } from "@/lib/workspace/session";
import {
  account,
  draftRuns,
  draftSettings,
  inboxVersions,
  messages,
  notes,
  teams,
  user,
} from "@letterdesk/database/schema";

import { addMember, createTenant } from "../support/fixtures";

const headers = vi.hoisted(() => vi.fn<() => Headers>());
vi.mock("next/headers", () => ({ headers }));

const origin = "http://localhost:3000";
const run = promisify(execFile);
let container: string | undefined;

async function redisUrl() {
  // Explicit opt-in for the live test, never use a developer's REDIS_URL by default.
  if (process.env.LETTERDESK_TEST_REDIS_URL) {
    return process.env.LETTERDESK_TEST_REDIS_URL;
  }

  const started = await run("docker", [
    "run",
    "--rm",
    "-d",
    "-p",
    "127.0.0.1::6379",
    "redis:7-alpine",
  ]);

  container = started.stdout.trim();
  const id = container;
  await vi.waitFor(
    async () => {
      const ping = await run("docker", ["exec", id, "redis-cli", "ping"]);
      expect(ping.stdout.trim()).toBe("PONG");
    },
    { timeout: 5000 },
  );

  const port = await run("docker", ["port", id, "6379/tcp"]);

  return "redis://" + port.stdout.trim();
}

afterAll(async () => {
  if (container) {
    await run("docker", ["rm", "-f", container]);
  }
});

async function fixture() {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", randomUUID());
  const tenant = await createTenant();
  const team = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Inbox" }),
  );

  const who = await addMember(tenant, team, randomUUID());
  const client = createRouterClient(privateRouter, {
    context: { who: { ...who, actor: "web", scopes: [] } },
  });

  return { who, client };
}

function mail(tenantId: string, thread = randomUUID()) {
  return {
    id: randomUUID(),
    tenantId,
    thread,
    sender: "customer@example.org",
    recipient: "team@example.org",
    subject: "Delivery",
    body: "A".repeat(250),
    status: "received" as const,
  };
}

test("the list pages threads, searches old bodies and keeps full history private", async () => {
  const { who, client } = await fixture();
  const thread = randomUUID();
  const entries = Array.from({ length: 42 }, () => mail(who.tenant, thread));
  entries[0].body = "earlier keyword";
  const others = Array.from({ length: 41 }, () => mail(who.tenant));
  await scoped(who.tenant, async (tx) => {
    await tx.insert(messages).values([...entries, ...others]);
    await tx.insert(notes).values({
      tenantId: who.tenant,
      thread,
      author: "Test",
      body: "handoff",
    });
  });

  const cache = new QueryClient();
  const first = await cache.fetchInfiniteQuery(inboxOptions(client));
  expect(first.pages[0].messages).toHaveLength(40);
  expect(first.pages[0].nextPage).toBe(1);
  expect(first.pages[0].openCount).toBe(42);
  expect(
    (await client.inbox({ page: 1, query: "", filters: {} })).messages,
  ).toHaveLength(2);

  const search = await client.inbox({
    page: 0,
    query: "keyword",
    filters: {
      channel: entries[0].recipient,
      status: "open",
      priority: "none",
      topic: "none",
    },
  });

  expect(search.messages).toHaveLength(1);
  expect(search.messages[0].body.length).toBeLessThanOrEqual(200);
  expect(search.messages[0].digest).toBe(
    receivedDigest(entries.map((item) => item.id)),
  );

  const page = await client.conversation({ thread });
  expect(page.messages).toHaveLength(40);
  expect(page.notes[0].body).toBe("handoff");
  expect.assert(page.nextCursor);
  const next = await client.conversation({ thread, cursor: page.nextCursor });
  expect(next.messages).toHaveLength(2);
  expect(next.nextCursor).toBeNull();
  expect(
    new Set([...page.messages, ...next.messages].map((row) => row.id)).size,
  ).toBe(42);

  const other = await fixture();
  expect(await other.client.conversation({ thread })).toEqual({
    messages: [],
    notes: [],
    nextCursor: null,
  });

  cache.clear();
});

function upgrade(originHeader = origin) {
  return new Request(origin + "/api/ws", {
    headers: { origin: originHeader, upgrade: "websocket" },
  });
}

test("socket admission rejects invalid origins, ordinary GETs and anonymous users", async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", randomUUID());
  vi.stubEnv("REDIS_URL", "");
  expect((await GET(upgrade())).status).toBe(503);
  vi.stubEnv("REDIS_URL", "redis://localhost");
  expect((await GET(upgrade("https://evil.example"))).status).toBe(403);
  expect((await GET(new Request(origin, { headers: { origin } }))).status).toBe(
    426,
  );

  headers.mockReturnValue(new Headers());
  expect((await GET(upgrade())).status).toBe(401);
});

async function signIn(userId: string) {
  const password = randomUUID();
  const [owner] = await db().select().from(user).where(eq(user.id, userId));
  await db()
    .insert(account)
    .values({
      id: randomUUID(),
      userId,
      accountId: userId,
      providerId: "credential",
      password: await hashPassword(password),
    });

  const response = await auth().api.signInEmail({
    body: { email: owner.email, password },
    asResponse: true,
  });

  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");

  headers.mockReturnValue(new Headers({ cookie }));

  return cookie;
}

test("commits reach authenticated sockets through Redis and reconnect recovers missed changes", async () => {
  const { who, client } = await fixture();
  const cookie = await signIn(who.userId);
  vi.stubEnv("REDIS_URL", await redisUrl());
  vi.stubEnv("VERCEL_ENV", "test-" + randomUUID());
  const redis = publisher();
  const key = streamKey();
  const server = createServer();
  const tasks: Array<Promise<void>> = [];
  const sockets: Array<WebSocket> = [];

  // Use the real Vercel upgrade helper and ws network stack on loopback.
  // Only the platform request context and next/headers are supplied locally.
  server.on("upgrade", (req, socket, head) => {
    vi.stubGlobal(Symbol.for("@vercel/request-context"), {
      get: () => ({
        upgradeWebSocket: () => ({ req, socket, head }),
        waitUntil: (task: Promise<void>) => tasks.push(task),
      }),
    });

    const request = upgrade();
    request.headers.set("cookie", cookie);
    void GET(request).then((response) => {
      if (!response.ok) {
        socket.destroy();
      }
    });
  });

  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  expect.assert(address && typeof address !== "string");

  const { port } = address;

  function connect() {
    const socket = new WebSocket("ws://127.0.0.1:" + port);
    sockets.push(socket);

    return socket;
  }

  try {
    const initial = await client.inbox();
    const browser = connect();
    expect(String((await once(browser, "message"))[0])).toBe(initial.revision);
    const second = connect();
    expect(String((await once(second, "message"))[0])).toBe(initial.revision);
    // Admission also recovers pending notifications. Let both recoveries
    // finish before asserting the exact stream entries from a single writer.
    // Otherwise an overlapping recovery can legitimately publish it twice.
    await Promise.all(tasks);
    const firstSignal = once(browser, "message");
    const secondSignal = once(second, "message");
    await redis.xadd(key, "*", "topic", topic(who.tenant, randomUUID()));
    const entry = mail(who.tenant);
    await scoped(who.tenant, (tx) => tx.insert(messages).values(entry));
    expect(String((await firstSignal)[0])).toBe("changed");
    expect(String((await secondSignal)[0])).toBe("changed");
    await Promise.all(tasks);
    const events = await redis.xrange(key, "-", "+");
    expect(events.map((event) => event[1][1])).toEqual([
      expect.any(String),
      topic(who.tenant, "workspace"),
    ]);

    expect(JSON.stringify(events)).not.toContain(entry.sender);
    expect(
      (await client.conversation({ thread: entry.thread })).messages[0].body,
    ).toBe(entry.body);

    const drafting = once(browser, "message");
    await scoped(who.tenant, async (tx) => {
      const [settings] = await tx.select().from(draftSettings);
      await tx.insert(draftRuns).values({
        tenantId: who.tenant,
        teamId: who.team,
        settingsId: settings.id,
        version: settings.version,
        source: entry.id,
        thread: entry.thread,
        status: "running",
      });
    });

    expect(String((await drafting)[0])).toBe("changed");
    await Promise.all(tasks);
    expect((await client.inbox()).progress).toMatchObject([
      { source: entry.id, status: "running" },
    ]);

    const closed = once(browser, "close");
    browser.close();
    await closed;
    const updated = await client.inbox();
    expect(updated.revision).not.toBe(initial.revision);
    const resumed = connect();
    expect(String((await once(resumed, "message"))[0])).toBe(updated.revision);

    const denied = once(resumed, "close");
    await auth().api.signOut({ headers: new Headers({ cookie }) });
    await redis.xadd(key, "*", "topic", topic(who.tenant, who.team));
    expect((await denied)[0]).toBe(4001);
    await retryNotifications(who.tenant);
    const pending = await scoped(who.tenant, (tx) =>
      tx.select().from(inboxVersions).where(eq(inboxVersions.pending, true)),
    );

    expect(pending).toEqual([]);
  } finally {
    for (const socket of sockets) {
      socket.terminate();
    }

    server.close();
    await Promise.allSettled(tasks);
    await redis.del(key);
    redis.disconnect();
  }
}, 60_000);
