import { createHmac } from "node:crypto";

import { test, assert, expect } from "vitest";

import { verifyEvent } from "@/lib/channels/ingress";

test("webhook fails closed and verifies raw event signatures without sending mail", async () => {
  const body = JSON.stringify({ type: "email.sent", data: {} });
  const request = (signature: string) =>
    new Request("https://example.org", {
      method: "POST",
      body,
      headers: {
        "svix-id": "evt_test",
        "svix-timestamp": time,
        "svix-signature": "v1," + signature,
      },
    });

  const time = String(Math.floor(Date.now() / 1000));
  const config = {
    mode: "webhook" as const,
    apiKey: "test",
    address: "inbox@example.org",
    secret: "whsec_" + Buffer.from("test").toString("base64"),
  };

  await expect(verifyEvent(request("bad"), config)).rejects.toThrow(
    /signature/i,
  );

  const signature = createHmac("sha256", "test")
    .update("evt_test." + time + "." + body)
    .digest("base64");

  assert.strictEqual(
    (await verifyEvent(request(signature), config)).type,
    "email.sent",
  );
});
