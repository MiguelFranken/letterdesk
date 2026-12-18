import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { inbound, replyInput, emailEvent } from "../lib/validation";
test("validate mailbox, timestamp and threading headers", () => {
  const m = {
    id: randomUUID(),
    sender: "a@example.org",
    recipient: "b@example.org",
    subject: "Test",
    text: "Hi",
    parent: null,
    messageId: null,
    createdAt: new Date().toISOString(),
  };
  assert.ok(inbound.safeParse(m).success);
  for (const change of [
    { sender: "bad" },
    { recipient: "a@example.org,b@example.org" },
    { createdAt: "yesterday" },
    { parent: "<a>\nBcc: other" },
  ])
    assert.equal(inbound.safeParse({ ...m, ...change }).success, false);
});
test("validate reply IDs, length and normalized body", () => {
  const m = { thread: randomUUID(), id: randomUUID(), text: " Hi " };
  assert.equal(replyInput.parse(m).text, "Hi");
  for (const change of [
    { thread: "bad" },
    { id: "" },
    { text: "  " },
    { text: "a".repeat(30001) },
  ])
    assert.equal(replyInput.safeParse({ ...m, ...change }).success, false);
  assert.equal(
    emailEvent.safeParse({ type: "email.received", data: { email_id: "bad" } })
      .success,
    false,
  );
});
