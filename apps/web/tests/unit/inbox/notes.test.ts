import { randomUUID } from "node:crypto";

import { test, assert } from "vitest";

import {
  inboxRevision,
  receivedDigest,
  settledThreads,
} from "@/lib/inbox/revision";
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

test("notes refresh the timeline independently of mail and settlement", () => {
  const id = randomUUID();
  const thread = randomUUID();
  const incoming = [{ id, thread, status: "received" as const }];
  const notes = [{ id: randomUUID() }, { id: randomUUID() }];
  assert.notStrictEqual(
    inboxRevision(incoming),
    inboxRevision(incoming, notes),
  );

  assert.strictEqual(
    inboxRevision(incoming, notes),
    inboxRevision(incoming, [...notes].reverse()),
  );

  assert.deepEqual(settledThreads(incoming), []);
  assert.deepEqual(
    settledThreads([{ ...incoming[0], settlement: receivedDigest([id]) }]),
    [thread],
  );
});
