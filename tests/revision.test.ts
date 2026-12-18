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
