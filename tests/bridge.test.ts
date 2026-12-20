import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { verifyBridge } from "../lib/connectors/ingress";

test("bridge rejects unsigned, altered, stale and malformed payloads before database access", async () => {
  const secret = "fixture".repeat(8);
  function post(body: string, time = Date.now(), signed = body) {
    const signature = createHmac("sha256", secret)
      .update(time + "." + signed)
      .digest("hex");
    return verifyBridge(
      new Request("https://example.org", {
        method: "POST",
        body,
        headers: {
          "x-bridge-time": String(time),
          "x-bridge-signature": signature,
        },
      }),
      {
        mode: "bridge",
        address: "inbox@example.org",
        secret,
        apiKey: "unused",
      },
    );
  }
  assert.equal(await post("{}", Date.now(), "tampered"), 401);
  assert.equal(await post("{}", Date.now() - 400000), 401);
  assert.equal(await post("{}"), 422);
  const event = {
    id: "test",
    recipient: "inbox@example.org",
    sender: "test@example.org",
    subject: "test",
    text: "hello",
    messageId: null,
    parent: null,
    createdAt: new Date().toISOString(),
  };
  assert.equal(
    await post(JSON.stringify({ ...event, recipient: "other@example.org" })),
    403,
  );
  assert.deepEqual(await post(JSON.stringify(event)), event);
});
