import { test, assert } from "vitest";

import { inboxRevision } from "@/lib/inbox/revision";

test("revision detects late arrivals, removal and status changes regardless of ordering", () => {
  const first = { id: "a", status: "received" } as const;
  const next = { id: "b", status: "pending" } as const;
  const before = inboxRevision([first, next]);
  assert.strictEqual(before, inboxRevision([next, first]));
  assert.notStrictEqual(before, inboxRevision([first]));
  assert.notStrictEqual(
    before,
    inboxRevision([first, { ...next, status: "sent" }]),
  );

  assert.notStrictEqual(before, inboxRevision([{ ...first, id: "c" }, next]));
});

import { receivedDigest, settledThreads } from "@/lib/inbox/revision";

test("settling follows the exact set of received IDs, including late arrivals", () => {
  const first = {
    id: "a",
    thread: "one",
    status: "received",
    settlement: receivedDigest(["a"]),
  } as const;

  const reply = { ...first, id: "b", status: "sent" } as const;
  assert.deepEqual(settledThreads([first, reply]), ["one"]);
  assert.deepEqual(settledThreads([first, reply, { ...first, id: "c" }]), []);
  assert.deepEqual(settledThreads([{ ...first, settlement: null }]), []);
  assert.notStrictEqual(
    inboxRevision([first]),
    inboxRevision([{ ...first, settlement: null }]),
  );

  assert.strictEqual(receivedDigest(["a", "c"]), receivedDigest(["c", "a"]));
});
