import { test, assert } from "vitest";

import type { Message } from "@/lib/inbox/mail";
import { avatarInitial, displayAddress } from "@/lib/inbox/mail";
import {
  groupThreads,
  mailboxOf,
  searchThreads,
  optimisticSettlement,
  prependOnce,
} from "@/lib/inbox/threads";

const incoming: Message = {
  id: "1",
  thread: "a",
  sender: "person@example.org",
  recipient: "support@example.org",
  status: "received",
  body: "Private booking",
  subject: "April",
  created_at: "2026-04-04T10:00:00Z",
};

const outgoing: Message = {
  ...incoming,
  id: "3",
  sender: incoming.recipient,
  recipient: incoming.sender,
  body: "Yes",
  status: "pending",
};

test("Instagram handles are searchable and initials skip leading punctuation", () => {
  const sender = "instagram:12345678";
  const senderLabel = displayAddress(sender, { [sender]: "@_test.user_" });
  const groups = [[{ ...incoming, sender, senderLabel }]];
  assert.deepEqual(searchThreads(groups, "TEST.user"), groups);
  assert.equal(avatarInitial(senderLabel), "t");
  assert.equal(displayAddress(sender), "Instagram · 5678");
  assert.equal(displayAddress(incoming.sender), incoming.sender);
});

test("group once in inbox order and match older mail across reply directions", () => {
  const second = {
    ...incoming,
    id: "2",
    thread: "b",
    recipient: "sales@example.org",
    body: "Gift",
  };

  const groups = groupThreads([outgoing, second, incoming]);
  assert.deepEqual(groups, [[outgoing, incoming], [second]]);
  assert.deepEqual(
    groups.map((ms) => mailboxOf(ms[0])),
    ["support@example.org", "sales@example.org"],
  );

  assert.deepEqual(searchThreads(groups, "BOOKING"), [groups[0]]);
  assert.strictEqual(searchThreads(groups, ""), groups);
});

test("independent optimistic changes preserve the server snapshot for rollback", () => {
  const base = { settled: new Set(["b"]), pending: new Set<string>() };
  const a = optimisticSettlement(base, { thread: "a", settled: true });
  const b = optimisticSettlement(a, { thread: "b", settled: false });
  assert.deepEqual([...base.settled], ["b"]);
  assert.deepEqual([...b.settled], ["a"]);
  assert.deepEqual([...b.pending], ["a", "b"]);
  assert.strictEqual(base.pending.size, 0);
});

test("confirmed messages replace pending previews without duplicates", () => {
  const sent = { ...outgoing, status: "sent" as const };
  assert.deepEqual(prependOnce([incoming], outgoing), [outgoing, incoming]);
  assert.deepEqual(prependOnce([sent, incoming], outgoing), [sent, incoming]);
});
