import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { verifyEvent } from "../lib/connectors/ingress";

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
  await assert.rejects(verifyEvent(request("bad"), config));
  const signature = createHmac("sha256", "test")
    .update("evt_test." + time + "." + body)
    .digest("base64");
  assert.equal(
    (await verifyEvent(request(signature), config)).type,
    "email.sent",
  );
});
