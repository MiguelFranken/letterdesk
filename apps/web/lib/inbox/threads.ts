import type { Message } from "./mail";

// The server returns newest first. Map insertion order preserves inbox order.
export function groupThreads(messages: Array<Message>) {
  const groups = new Map<string, Array<Message>>();
  for (const message of messages) {
    const thread = groups.get(message.thread);
    if (thread) {
      thread.push(message);
    } else {
      groups.set(message.thread, [message]);
    }
  }

  return [...groups.values()];
}

// Incoming snapshots and optimistic edits replace message objects. Cache
// normalized text only for searched messages and release it with the snapshot.
const searchable = new WeakMap<Message, string>();

function searchText(message: Message) {
  const cached = searchable.get(message);
  if (cached !== undefined) {
    return cached;
  }

  const text = [
    message.sender,
    message.senderLabel,
    message.subject,
    message.body,
  ]
    .join(" ")
    .toLowerCase();

  searchable.set(message, text);

  return text;
}

export function searchThreads(groups: Array<Array<Message>>, query: string) {
  if (!query) {
    return groups;
  }

  const term = query.toLowerCase();

  return groups.filter((group) =>
    group.some((message) => searchText(message).includes(term)),
  );
}

export type SettlementChange = {
  thread: string;
  settled: boolean;
  received: Array<string>;
  digest?: string;
};

export function confirmSettlement<
  T extends { messages: Array<Message>; settledIds: Array<string> },
>(snapshot: T, change: SettlementChange): T {
  const { thread, received, settled } = change;
  if (snapshot.settledIds.includes(thread) === settled) {
    return snapshot;
  }

  // The list carries the complete received digest, even for paged history.
  if (change.digest) {
    const current = snapshot.messages.find((m) => m.thread === thread);
    if (current?.digest !== change.digest) {
      return snapshot;
    }
  }

  // A new reply may already have arrived while the action ran.
  const expected = new Set(received);
  for (const message of snapshot.messages) {
    if (message.thread === thread && message.status === "received") {
      if (!expected.delete(message.id)) {
        return snapshot;
      }
    }
  }

  if (expected.size) {
    return snapshot;
  }

  const settledIds = settled
    ? [...snapshot.settledIds, thread]
    : snapshot.settledIds.filter((id) => id !== thread);

  return { ...snapshot, settledIds };
}

export type SettlementView = { settled: Set<string>; pending: Set<string> };

export function optimisticSettlement(
  state: SettlementView,
  change: { thread: string; settled: boolean },
) {
  const settled = new Set(state.settled);
  if (change.settled) {
    settled.add(change.thread);
  } else {
    settled.delete(change.thread);
  }

  return { settled, pending: new Set(state.pending).add(change.thread) };
}

export function prependOnce<T extends { id: string }>(all: Array<T>, entry: T) {
  return all.some((m) => m.id === entry.id) ? all : [entry, ...all];
}

// Use the workspace side of the exchange,
// even if the latest item is an outgoing reply or the channel changed.
export function mailboxOf(m: Message) {
  return m.status === "received" ? m.recipient : m.sender;
}
