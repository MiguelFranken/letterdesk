import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { test, assert, vi } from "vitest";

import { scoped } from "@/lib/db";
import { deliver } from "@/lib/process";
import { seal } from "@/lib/workspace/vault";
import { channels, messages } from "@letterdesk/database/schema";

import { createTenant } from "../support/fixtures";

// The disposable CI database has no mail provider credentials or real mail.
test("delivery uses the selected workspace and rejects stale jobs", async () => {
  const tenant = await createTenant();
  const sender = "hello@example.org";
  const recipient = "customer@example.org";
  const thread = randomUUID();
  const id = randomUUID();
  const stale = randomUUID();
  const version = randomUUID();
  const apiKey = "re_" + randomUUID();
  await scoped(tenant, async (tx) => {
    await tx.insert(channels).values({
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
      { ...base, id, status: "pending", signature: "Regards,\n<Support>" },
      { ...base, id: stale, status: "pending" },
    ]);
  });

  let calls = 0;
  vi.stubGlobal(
    "fetch",
    async (url: RequestInfo | URL, options?: RequestInit) => {
      const request = new Request(url, options);
      assert.strictEqual(request.url, "https://api.resend.com/emails");
      assert.ok(request.headers.get("authorization") === "Bearer " + apiKey);
      const body = await request.json();
      assert.strictEqual(body.from, sender);
      assert.strictEqual([body.to].flat()[0], recipient);
      assert.strictEqual(body.text, "Reply text\n\nRegards,\n<Support>");
      assert.match(body.html, /Reply text/);
      assert.match(body.html, /Regards,\s*&lt;Support&gt;/);
      assert.strictEqual(body.headers["In-Reply-To"], "<parent@example.org>");
      calls++;

      return Response.json({ id: randomUUID() });
    },
  );

  await deliver(tenant, version, id);
  await deliver(tenant, version, id); // Redelivered workflow step must not send twice.
  await deliver(tenant, randomUUID(), stale);
  const rows = await scoped(tenant, (tx) =>
    tx.select().from(messages).where(eq(messages.thread, thread)),
  );

  assert.strictEqual(calls, 1);
  assert.strictEqual(rows.find((m) => m.id === id)?.status, "sent");
  assert.strictEqual(rows.find((m) => m.id === stale)?.status, "failed");
});
