import { test } from "node:test";
import assert from "node:assert/strict";
import { inboxRevision } from "../lib/revision";
test("revision detects late arrivals, removal and status changes regardless of ordering", () => {
  const first = { id: "a", status: "received" } as const;
  const next = { id: "b", status: "pending" } as const;
  const before = inboxRevision([first, next]);
  assert.equal(before, inboxRevision([next, first]));
  assert.notEqual(before, inboxRevision([first]));
  assert.notEqual(before, inboxRevision([first, { ...next, status: "sent" }]));
  assert.notEqual(before, inboxRevision([{ ...first, id: "c" }, next]));
});

import { receivedDigest, settledThreads } from "../lib/revision";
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
  assert.notEqual(
    inboxRevision([first]),
    inboxRevision([{ ...first, settlement: null }]),
  );
  assert.equal(receivedDigest(["a", "c"]), receivedDigest(["c", "a"]));
});
