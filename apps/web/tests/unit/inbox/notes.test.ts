import { randomUUID } from "node:crypto";

import { test, assert } from "vitest";

import { noteInput, replyInput } from "@/lib/inbox/validation";

test("private notes have no customer delivery fields and cannot be parsed as replies", () => {
  const note = { thread: randomUUID(), body: " Handoff " };
  assert.deepEqual(noteInput.parse(note), {
    ...note,
    body: "Handoff",
  });

  assert.strictEqual(replyInput.safeParse(note).success, false);
  for (const invalid of [
    { author: "Fake" },
    { body: " " },
    { thread: "unknown" },
    { body: "x".repeat(10_001) },
    { recipient: "someone@example.org" },
  ]) {
    assert.strictEqual(
      noteInput.safeParse({ ...note, ...invalid }).success,
      false,
    );
  }
});
