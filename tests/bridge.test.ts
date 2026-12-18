import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { POST } from "../app/api/webhooks/bridge/route";

test("bridge rejects unsigned, altered, stale and malformed payloads before database access", async () => {
  const secret = "fixture".repeat(8);
  function post(body: string, time = Date.now(), signed = body) {
    const signature = createHmac("sha256", secret)
      .update(time + "." + signed)
      .digest("hex");
    return POST(
      new Request("https://example.org", {
        method: "POST",
        body,
        headers: {
          "x-bridge-time": String(time),
          "x-bridge-signature": signature,
        },
      }),
    );
  }
  delete process.env.LETTERDESK_BRIDGE_SECRET;
  assert.equal((await post("{}")).status, 503);
  process.env.LETTERDESK_BRIDGE_SECRET = secret;
  assert.equal((await POST(new Request("https://example.org"))).status, 401);
  assert.equal((await post("{}", Date.now(), "tampered")).status, 401);
  assert.equal((await post("{}", Date.now() - 400000)).status, 401);
  assert.equal((await post("{}")).status, 422);
});
