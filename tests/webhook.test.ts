import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { POST } from "../app/api/webhooks/resend/route";

test("webhook fails closed and verifies raw event signatures without sending mail", async () => {
  delete process.env.RESEND_WEBHOOK_SECRET;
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
  assert.equal((await POST(request("bad"))).status, 503);
  process.env.RESEND_WEBHOOK_SECRET =
    "whsec_" + Buffer.from("test").toString("base64");
  process.env.RESEND_API_KEY = "test";
  process.env.INBOX_ADDRESS = "inbox@example.org";
  assert.equal((await POST(request("bad"))).status, 401);
  const signature = createHmac("sha256", "test")
    .update("evt_test." + time + "." + body)
    .digest("base64");
  assert.equal((await POST(request(signature))).status, 204);
});
