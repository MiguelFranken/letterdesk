import { createHmac, randomUUID } from "node:crypto";

import { expect, test, vi } from "vitest";

import { GET, POST } from "@/app/api/webhooks/instagram/route";
import { queueReply } from "@/lib/api/commands";
import { instagram } from "@/lib/channels/instagram";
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
  accessToken: randomUUID(),
  appSecret: randomUUID(),
  verifyToken: randomUUID(),
  enabled: "on",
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
  const tenant = await createTenant();
  const api = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ user_id: credentials.accountId }));

  vi.stubGlobal("fetch", api);
  const form = new FormData();
  for (const [key, value] of Object.entries(credentials)) {
    form.set(key, value);
  }

  expect(await instagram.saveChannel(tenant, form)).toBe(true);
  const { version, summary } = await instagram.active(tenant);
  expect(summary).toEqual({
    version,
    enabled: true,
    accountId: credentials.accountId,
  });

  const url = "https://example.org/api/webhooks/instagram?workspace=" + tenant;
  const rows = () => scoped(tenant, (tx) => tx.select().from(messages));

  function post(
    events: Array<unknown>,
    secret: string = credentials.appSecret,
    id = credentials.accountId,
  ) {
    const body = JSON.stringify({
      object: "instagram",
      entry: [{ id, messaging: events }],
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
    url + "&hub.mode=subscribe&hub.challenge=00123&hub.verify_token=";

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

  const form = new FormData();
  form.set("version", version);
  form.set("accountId", credentials.accountId);
  expect(await instagram.saveChannel(tenant, form)).toBe(true);
  expect((await post([dm("a")])).status).toBe(404);
  expect(await instagram.saveChannel(tenant, form)).toBe(false);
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
  expect(api).toHaveBeenCalledTimes(2);
  const [url, options] = api.mock.calls[1];
  expect(url).toBe(
    "https://graph.instagram.com/v25.0/" + credentials.accountId + "/messages",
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

test("wrong account tokens cannot overwrite working credentials", async () => {
  const { tenant, api, version } = await setup();
  const form = new FormData();
  form.set("accountId", credentials.accountId);
  form.set("accessToken", randomUUID());
  form.set("version", version);
  form.set("enabled", "on");
  api.mockResolvedValueOnce(Response.json({ user_id: "999" }));
  expect(await instagram.saveChannel(tenant, form)).toBe(false);
  expect((await instagram.active(tenant)).version).toBe(version);
  form.set("accountId", "999");
  expect(await instagram.saveChannel(tenant, form)).toBe(false);
});
