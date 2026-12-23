import { createHmac, randomInt, randomUUID } from "node:crypto";

import { expect, test, vi } from "vitest";

import { GET, POST } from "@/app/api/webhooks/instagram/route";
import { queueReply } from "@/lib/api/commands";
import {
  connect,
  destination,
  disconnect,
  instagram,
  refreshSubscription,
} from "@/lib/channels/instagram";
import { beginLogin, finishLogin } from "@/lib/channels/instagram-login";
import { recoverInstagram } from "@/lib/channels/instagram-recovery";
import { saveChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { inboxSnapshot } from "@/lib/inbox/snapshot";
import { deliver } from "@/lib/process";
import { messages } from "@letterdesk/database/schema";

import { createTenant } from "../support/fixtures";

const start = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock("workflow/api", () => ({ start }));

const credentials = {
  accountId: "17841400000000001",
  username: "letterdesk_test",
  accessToken: randomUUID(),
  appSecret: randomUUID(),
  verifyToken: randomUUID(),
};

function dm(mid: string, sender = "123", timestamp = Date.now() - 5000) {
  return {
    sender: { id: sender },
    recipient: { id: credentials.accountId },
    timestamp,
    message: { mid, text: "Hallo 👋" },
  };
}

async function setup() {
  credentials.accountId = "178414" + randomInt(10_000_000_000, 99_999_999_999);
  const tenant = await createTenant();
  vi.stubEnv("META_APP_SECRET", credentials.appSecret);
  vi.stubEnv("META_VERIFY_TOKEN", credentials.verifyToken);
  vi.stubEnv("META_APP_ID", "1234");
  vi.stubEnv("META_LOGIN_CONFIG_ID", "5678");
  vi.stubEnv("BETTER_AUTH_URL", "https://example.org");

  const api = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ success: true }));

  vi.stubGlobal("fetch", api);
  expect(await connect(tenant, null, credentials)).toBe(true);
  const { version, summary } = await instagram.active(tenant);
  expect(summary).toEqual({
    recovering: false,
    version,
    enabled: true,
    accountId: credentials.accountId,
    username: credentials.username,
  });

  const url = "https://example.org/api/webhooks/instagram";
  const rows = () => scoped(tenant, (tx) => tx.select().from(messages));

  function post(
    events: Array<unknown>,
    secret: string = credentials.appSecret,
    id = credentials.accountId,
    standby: Array<unknown> = [],
  ) {
    const body = JSON.stringify({
      object: "instagram",
      entry: [{ id, messaging: events, standby }],
    });

    const signature = createHmac("sha256", secret).update(body).digest("hex");

    return POST(
      new Request(url, {
        method: "POST",
        body,
        headers: { "x-hub-signature-256": "sha256=" + signature },
      }),
    );
  }

  return { tenant, version, url, rows, post, api };
}

test("Instagram validates the challenge, signature, destination and channel state", async () => {
  const { post, url, rows, tenant, version } = await setup();
  const challenge =
    url + "?hub.mode=subscribe&hub.challenge=00123&hub.verify_token=";

  expect((await GET(new Request(challenge + randomUUID()))).status).toBe(403);
  expect(
    await (await GET(new Request(challenge + credentials.verifyToken))).text(),
  ).toBe("00123");

  expect((await POST(new Request(url, { method: "POST" }))).status).toBe(401);
  expect((await post([dm("a")], "wrong")).status).toBe(401);
  await post([dm("a")], credentials.appSecret, "999");
  await post([
    { ...dm("b"), recipient: { id: "999" } },
    { ...dm("c"), message: { mid: "c", text: "echo", is_echo: true } },
    dm("d", credentials.accountId),
    { read: {} },
  ]);

  expect(await rows()).toHaveLength(0);

  expect(await disconnect(tenant, version)).toBe("revoked");
  expect(await destination(credentials.accountId)).toBeUndefined();
  expect((await post([dm("a")])).status).toBe(200);
  expect(await rows()).toHaveLength(0);
  expect(await disconnect(tenant, version)).toBe("changed");
});

test("standby and primary deliveries share the same deduplication key", async () => {
  const { rows, post } = await setup();
  const message = dm("standby");
  const echo = {
    ...dm("echo"),
    message: { mid: "echo", text: "sent", is_echo: true },
  };

  await post([], undefined, undefined, [message, echo]);
  expect(await rows()).toHaveLength(1);
  await post([message]);
  expect(await rows()).toHaveLength(1);
});

test("refresh checks the current app and probes inbox access without reading text", async () => {
  const { tenant, version, api } = await setup();
  expect(await refreshSubscription(tenant, randomUUID())).toBe("changed");
  expect(api).toHaveBeenCalledTimes(1);
  const app = { id: "1234", subscribed_fields: ["messages", "standby"] };
  api
    .mockResolvedValueOnce(Response.json({ success: true }))
    .mockResolvedValueOnce(Response.json({ data: [app] }))
    .mockResolvedValueOnce(Response.json({ data: [] }));

  expect(await refreshSubscription(tenant, version)).toBe(
    "renewed.subscribed.empty",
  );

  expect(await new Request(...api.mock.calls[1]).text()).toBe(
    "subscribed_fields=messages%2Cstandby",
  );

  expect(api.mock.calls[3][0]).toContain("fields=id&limit=1");

  api
    .mockResolvedValueOnce(
      Response.json({ error: { code: 100 } }, { status: 400 }),
    )
    .mockResolvedValueOnce(Response.json({ success: true }))
    .mockResolvedValueOnce(Response.json({ data: [{ ...app, id: "999" }] }))
    .mockResolvedValueOnce(
      Response.json({ error: { code: 10 } }, { status: 403 }),
    );

  expect(await refreshSubscription(tenant, version)).toBe(
    "basic.missing.graph10",
  );

  expect(await new Request(...api.mock.calls[5]).text()).toBe(
    "subscribed_fields=messages",
  );
});

test("inbox checks survive an unexpected app listing without exposing data", async () => {
  const { tenant, version, api } = await setup();
  api
    .mockResolvedValueOnce(Response.json({ success: true }))
    .mockResolvedValueOnce(
      Response.json({ data: [{ subscribed_fields: ["messages"] }] }),
    )
    .mockResolvedValueOnce(Response.json({ data: [{ id: "private" }] }));

  expect(await refreshSubscription(tenant, version)).toBe(
    "renewed.unknown.readable",
  );
});

test("recovery requires activation, checks recipients and deduplicates webhook retries", async () => {
  const { tenant, version, post, rows, api } = await setup();
  expect(await recoverInstagram(tenant)).toBe("idle");
  const time = new Date().toISOString();
  const item = {
    id: "recovered",
    from: { id: "123" },
    to: { data: [{ id: credentials.accountId }] },
    message: "Recent test",
    created_time: time,
  };

  api
    .mockResolvedValueOnce(
      Response.json({ data: [{ id: "thread", updated_time: time }] }),
    )
    .mockResolvedValueOnce(
      Response.json({
        data: [
          item,
          { ...item, id: "old", created_time: "2020-01-01T10:00:00Z" },
          { ...item, id: "wrong", to: { data: [{ id: "999" }] } },
          { ...item, id: "outgoing", from: { id: credentials.accountId } },
        ],
      }),
    );

  expect(await recoverInstagram(tenant, { version, enabled: true })).toBe(
    "received",
  );

  expect(await rows()).toHaveLength(1);
  await post([dm("recovered")]);
  expect(await rows()).toHaveLength(1);
  expect(await recoverInstagram(tenant)).toBe("idle");
  await recoverInstagram(tenant, { version, enabled: false });
  expect((await instagram.active(tenant)).summary.recovering).toBe(false);
  expect(api).toHaveBeenCalledTimes(3);
});

test("recovery keeps its cursor on provider errors and advances on quiet inboxes", async () => {
  const { tenant, version, api } = await setup();
  const change = { version, enabled: true };
  api
    .mockResolvedValueOnce(
      Response.json({ error: { code: 10 } }, { status: 403 }),
    )
    .mockResolvedValueOnce(Response.json({ data: [] }));

  expect(await recoverInstagram(tenant, change)).toBe("graph10");
  expect(await recoverInstagram(tenant, change)).toBe("quiet");
  expect(
    await recoverInstagram(tenant, { ...change, version: randomUUID() }),
  ).toBe("idle");

  expect(api).toHaveBeenCalledTimes(3);
});

test("the first inbox response contains profiles and reloads need no Graph request", async () => {
  const { tenant, api, post, rows } = await setup();
  const who = { tenant, team: randomUUID() };
  const picture = "https://lookaside.fbsbx.com/ig_messaging_cdn/?asset_id=123";
  await post([dm("first"), dm("second", "456")]);
  vi.stubEnv("BETTER_AUTH_URL", "https://example.org");
  api.mockImplementation(async (url) => {
    const id = typeof url === "string" && url.includes("/123?") ? "123" : "456";

    return Response.json({
      id,
      username: id === "123" ? "_test.user_" : "second",
      profile_pic: id === "123" ? picture : "https://evil.example/track",
    });
  });

  const first = await inboxSnapshot(who);
  expect(first.names).toEqual({
    ["instagram:" + credentials.accountId]: "@letterdesk_test",
    "instagram:123": "@_test.user_",
    "instagram:456": "@second",
  });

  expect(
    first.messages.find((m) => m.sender === "instagram:123"),
  ).toMatchObject({
    senderLabel: "@_test.user_",
    senderPicture: picture,
  });

  expect(
    first.messages.find((m) => m.sender === "instagram:456")?.senderPicture,
  ).toBeUndefined();

  expect((await rows()).map((row) => row.sender).sort()).toEqual([
    "instagram:123",
    "instagram:456",
  ]);

  api.mockReset();
  expect((await inboxSnapshot(who)).messages).toEqual(first.messages);
  expect(api).not.toHaveBeenCalled();
  expect(
    (await inboxSnapshot({ ...who, tenant: await createTenant() })).names,
  ).toEqual({});
});

test("restricted profiles resolve through matching participants only", async () => {
  const { tenant, api, post } = await setup();
  vi.stubEnv("BETTER_AUTH_URL", "https://example.org");
  await post([dm("first")]);
  const participants = [
    { id: "123", username: "test" },
    { id: "888", username: "other" },
  ];

  api
    .mockRejectedValueOnce(Error("restricted"))
    .mockResolvedValueOnce(
      Response.json({ data: [{ participants: { data: participants } }] }),
    );

  const snapshot = await inboxSnapshot({ tenant, team: randomUUID() });
  expect(snapshot.messages[0].senderLabel).toBe("@test");
  expect(snapshot.names["instagram:888"]).toBeUndefined();
});

test("concurrent DMs share one thread per sender and retries deduplicate", async () => {
  const { rows, post } = await setup();
  await Promise.all([post([dm("a")]), post([dm("b")])]);
  await post([
    dm("a"),
    dm("b"),
    {
      ...dm("c", "456"),
      message: { mid: "c", attachments: [{ type: "image" }] },
    },
  ]);

  const all = await rows();
  expect(all).toHaveLength(3);
  const pair = all.filter((m) => m.sender === "instagram:123");
  expect(pair).toHaveLength(2);
  expect(pair[0].thread).toBe(pair[1].thread);
  expect(pair[0].body).toBe("Hallo 👋");
  const other = all.find((m) => m.sender === "instagram:456");
  expect(other?.thread).not.toBe(pair[0].thread);
  expect(other?.body).toContain("attachments");
});

test("a workspace with Resend replies to Instagram only through Graph", async () => {
  const { rows, post, api, tenant, version } = await setup();
  const mail = new FormData();
  mail.set("address", "test@example.org");
  mail.set("apiKey", "re_" + randomUUID());
  mail.set("mode", "manual");
  mail.set("enabled", "on");
  expect(await saveChannel(tenant, mail)).toBe(true);
  await post([dm("a")]);
  vi.stubEnv("BETTER_AUTH_URL", "https://example.org");
  api.mockResolvedValueOnce(Response.json({ id: "123", username: "test" }));
  const snapshot = await inboxSnapshot({ tenant, team: randomUUID() });
  expect(snapshot.mailbox).toBe("test@example.org");
  expect(snapshot.instagram).toBe("instagram:" + credentials.accountId);
  const [parent] = await rows();
  const id = randomUUID();
  await queueReply(tenant, parent.thread, id, "Hallo!");
  expect(start).toHaveBeenCalledWith(deliver, [tenant, version, id]);
  api.mockResolvedValueOnce(Response.json({ message_id: "sent-id" }));
  await deliver(tenant, version, id);
  await deliver(tenant, version, id);
  expect(api).toHaveBeenCalledTimes(3);
  const [url, options] = api.mock.calls[2];
  expect(url).toBe(
    "https://graph.facebook.com/v25.0/" + credentials.accountId + "/messages",
  );

  expect(options?.headers).toMatchObject({
    Authorization: "Bearer " + credentials.accessToken,
  });

  expect(await new Request(url, options).json()).toEqual({
    recipient: { id: "123" },
    message: { text: "Hallo!" },
  });

  expect((await rows()).find((m) => m.id === id)).toMatchObject({
    status: "sent",
    providerId: "instagram:" + credentials.accountId + ":sent-id",
  });
});

test("expired DMs and changed credentials prevent delivery", async () => {
  const { post, rows, tenant, api } = await setup();
  await post([dm("old", "123", Date.now() - 86_500_000)]);
  const [old] = await rows();
  await expect(
    queueReply(tenant, old.thread, randomUUID(), "late"),
  ).rejects.toThrow("window closed");

  await post([dm("new")]);
  const id = randomUUID();
  await queueReply(tenant, old.thread, id, "reply");
  await deliver(tenant, randomUUID(), id);
  expect((await rows()).find((m) => m.id === id)?.status).toBe("failed");
  expect(api).toHaveBeenCalledTimes(1);
});

test("an ambiguous Graph timeout is never automatically sent twice", async () => {
  const { rows, post, api, tenant, version } = await setup();
  await post([dm("a")]);
  const [parent] = await rows();
  const id = randomUUID();
  await queueReply(tenant, parent.thread, id, "Test");
  api.mockRejectedValueOnce(Error("timeout"));
  await deliver(tenant, version, id);
  await deliver(tenant, version, id);
  expect(api).toHaveBeenCalledTimes(2);
  expect((await rows()).find((m) => m.id === id)?.status).toBe("failed");
});

test("OAuth binds login to one workspace, owner, state and channel version", async () => {
  const { tenant, api, version } = await setup();
  const who = { tenant, owner: true, userId: randomUUID() };
  const { cookie, url } = await beginLogin(who);
  const params = new URL(url).searchParams;
  expect(params.get("config_id")).toBe("5678");
  expect(params.get("redirect_uri")).toBe(
    "https://example.org/api/instagram/callback",
  );

  expect(url).not.toContain(credentials.appSecret);
  expect(await finishLogin(who, cookie, params)).toBe("failed");
  params.set("code", "test");
  const wrong = new URLSearchParams(params);
  wrong.set("state", "wrong");
  expect(await finishLogin(who, cookie, wrong)).toBe("failed");
  expect(await finishLogin({ ...who, owner: false }, cookie, params)).toBe(
    "failed",
  );

  await expect(
    finishLogin({ ...who, tenant: randomUUID() }, cookie, params),
  ).rejects.toThrow(/authenticate|auth tag/i);

  await expect(
    finishLogin({ ...who, userId: randomUUID() }, cookie, params),
  ).rejects.toThrow(/authenticate|auth tag/i);

  expect(api).toHaveBeenCalledTimes(1);

  const profile = { id: credentials.accountId, username: credentials.username };
  api
    .mockResolvedValueOnce(
      Response.json({ access_token: credentials.accessToken }),
    )
    .mockResolvedValueOnce(Response.json({ data: [profile, profile] }));

  expect(await finishLogin(who, cookie, params)).toBe("selection");
  api
    .mockResolvedValueOnce(
      Response.json({ access_token: credentials.accessToken }),
    )
    .mockResolvedValueOnce(Response.json({ data: [profile] }))
    .mockResolvedValueOnce(Response.json({ success: true }));

  expect(await finishLogin(who, cookie, params)).toBe("connected");
  expect((await instagram.active(tenant)).version).not.toBe(version);
  expect(await connect(tenant, version, credentials)).toBe(false);
  expect(await destination(credentials.accountId)).toBe(tenant);
});

test("routing is exclusive and failed subscriptions leave no credentials", async () => {
  const { tenant, version, api } = await setup();
  const other = await createTenant();
  await expect(connect(other, null, credentials)).rejects.toThrow(
    /instagram_routes/,
  );

  expect(await instagram.readChannel(other)).toBeNull();
  expect(await destination(credentials.accountId)).toBe(tenant);

  api.mockResolvedValueOnce(Response.json({ success: true }));
  expect(await disconnect(tenant, version)).toBe("disconnected");
  expect((await instagram.readChannel(tenant))?.config.accessToken).toBe("");
  api.mockResolvedValueOnce(new Response(null, { status: 403 }));
  await expect(connect(other, null, credentials)).rejects.toThrow(
    "Instagram request failed",
  );

  expect(await instagram.readChannel(other)).toBeNull();
  expect(await destination(credentials.accountId)).toBeUndefined();
});
