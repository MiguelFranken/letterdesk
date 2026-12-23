import { randomUUID, createHmac } from "node:crypto";

import { expect, vi, test } from "vitest";

import { POST } from "@/app/api/webhooks/resend/route";
import { active, saveChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { receive } from "@/lib/process";
import { messages } from "@letterdesk/database/schema";

import { createTenant } from "../support/fixtures";

const start = vi.hoisted(() =>
  vi.fn<(workflow: unknown, args: Array<string>) => Promise<void>>(),
);

vi.mock("workflow/api", () => ({ start }));

async function channel() {
  const tenant = await createTenant();
  const secret = randomUUID();
  const form = new FormData();
  for (const [key, value] of Object.entries({
    address: "support@example.org",
    mode: "webhook",
    apiKey: "re_" + randomUUID(),
    secret: "whsec_" + Buffer.from(secret).toString("base64"),
    enabled: "on",
  })) {
    form.set(key, value);
  }

  expect(await saveChannel(tenant, form)).toBe(true);
  const { version } = await active(tenant);

  return { tenant, version, secret };
}

test("only signed, valid received events enqueue the current channel version", async () => {
  const { tenant, version, secret } = await channel();
  const id = randomUUID();

  async function post(type: string, email_id: string, key: string = secret) {
    const body = JSON.stringify({ type, data: { email_id } });
    const time = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", key)
      .update("evt." + time + "." + body)
      .digest("base64");

    const response = await POST(
      new Request(
        "https://example.org/api/webhooks/resend?workspace=" + tenant,
        {
          method: "POST",
          body,
          headers: {
            "svix-signature": "v1," + signature,
            "svix-id": "evt",
            "svix-timestamp": time,
          },
        },
      ),
    );

    return response.status;
  }

  expect(await post("email.received", id, "wrong")).toBe(401);
  expect(await post("email.received", "invalid")).toBe(422);
  expect(await post("email.sent", id)).toBe(204);
  expect(start).not.toHaveBeenCalled();
  expect(await post("email.received", id)).toBe(204);
  expect(start).toHaveBeenCalledExactlyOnceWith(receive, [tenant, version, id]);
});

test("receiving ignores misrouted email and retries, storing the reply address and plain text fallback", async () => {
  const { tenant, version } = await channel();
  const id = randomUUID();
  const message = {
    from: "Mira <mira@example.org>",
    reply_to: ["reply@example.org"],
    to: ["support@example.org"],
    html: "<p>Hello</p>",
    subject: "Booking",
    message_id: "<one@example.org>",
    headers: {},
    created_at: new Date().toISOString(),
  };

  const fetchMail = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(
      Response.json({ ...message, received_for: ["elsewhere@example.org"] }),
    )
    .mockResolvedValueOnce(Response.json(message));

  vi.stubGlobal("fetch", fetchMail);
  await receive(tenant, version, id);
  expect(await scoped(tenant, (tx) => tx.select().from(messages))).toHaveLength(
    0,
  );

  await receive(tenant, version, id);
  await receive(tenant, version, id);
  expect(fetchMail).toHaveBeenCalledTimes(2);
  expect(
    await scoped(tenant, (tx) => tx.select().from(messages)),
  ).toMatchObject([
    {
      body: "Hello",
      sender: "reply@example.org",
      providerId: id,
      status: "received",
    },
  ]);
});
