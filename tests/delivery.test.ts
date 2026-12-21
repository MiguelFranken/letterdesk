import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, scoped } from "../lib/db";
import { connectors, messages } from "../db/schema";
import { seal } from "../lib/connectors/vault";
import { deliver } from "../lib/process";

// The disposable CI database has no mail provider credentials or real mail.
test(
  "delivery uses the selected workspace and rejects stale jobs",
  { skip: !process.env.DELIVERY_TEST_TENANT },
  async () => {
    const tenant = process.env.DELIVERY_TEST_TENANT!;
    const sender = "hello@example.org",
      recipient = "customer@example.org";
    const thread = randomUUID(),
      id = randomUUID(),
      stale = randomUUID(),
      version = randomUUID();
    const apiKey = "re_" + randomUUID();
    await scoped(tenant, async (tx) => {
      await tx.insert(connectors).values({
        tenantId: tenant,
        kind: "resend",
        version,
        enabled: true,
        config: seal(tenant, "resend", {
          mode: "bridge",
          address: sender,
          apiKey,
          secret: randomUUID(),
        }),
      });
      const base = {
        tenantId: tenant,
        thread,
        subject: "Test",
        body: "Reply text",
        sender,
        recipient,
      };
      await tx.insert(messages).values([
        {
          ...base,
          sender: recipient,
          recipient: sender,
          status: "received",
          internetId: "<parent@example.org>",
        },
        { ...base, id, status: "pending" },
        { ...base, id: stale, status: "pending" },
      ]);
    });
    const original = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      const request = new Request(url, options);
      assert.equal(request.url, "https://api.resend.com/emails");
      assert.ok(request.headers.get("authorization") === "Bearer " + apiKey);
      const body = await request.json();
      assert.equal(body.from, sender);
      assert.equal([body.to].flat()[0], recipient);
      assert.equal(body.text, "Reply text");
      assert.match(body.html, /Reply text/);
      assert.equal(body.headers["In-Reply-To"], "<parent@example.org>");
      calls++;
      return Response.json({ id: randomUUID() });
    };
    try {
      await deliver(tenant, version, id);
      await deliver(tenant, randomUUID(), stale);
      const rows = await scoped(tenant, (tx) =>
        tx.select().from(messages).where(eq(messages.thread, thread)),
      );
      assert.equal(calls, 1);
      assert.equal(rows.find((m) => m.id === id)?.status, "sent");
      assert.equal(rows.find((m) => m.id === stale)?.status, "failed");
    } finally {
      globalThis.fetch = original;
      await db().$client.end();
    }
  },
);
