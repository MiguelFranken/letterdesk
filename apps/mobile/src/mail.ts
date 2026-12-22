import type { LetterdeskClient } from "@letterdesk/api-client";
export type Message = Awaited<
  ReturnType<LetterdeskClient["messages"]["list"]>
>["items"][number];
export type Draft = { sourceId: string; text: string; requestId: string };
export function history(chunks: Message[]) {
  const byId = new Map<string, Message>();
  for (const item of chunks) {
    const previous = byId.get(item.id);
    if (!previous) byId.set(item.id, { ...item });
    else if (item.offset > previous.offset) {
      previous.body += item.body;
      previous.offset = item.offset;
      previous.truncated = item.truncated;
    }
  }
  return [...byId.values()];
}

export function sample(): LetterdeskClient {
  const rows = [
    [
      "Mira",
      "Spring workshop dates",
      "Hi there,\n\nMy sister and I are planning a weekend in April. Do you have a Saturday workshop with two spots left? We’re both complete beginners.\n\nThanks so much,\nMira",
    ],
    [
      "Leo",
      "Gift voucher",
      "Could you send a printable version of the voucher? It’s a birthday present.",
    ],
    [
      "Sara",
      "Private group booking",
      "Would it be possible to book a private session for eight people in June?",
    ],
  ].map(([name, subject, body], index) => {
    const messages: Message[] = [
      {
        id: name,
        sender: name.toLowerCase() + "@example.com",
        recipient: "hello@example.org",
        subject,
        body,
        status: "received",
        createdAt: new Date(Date.now() - (index + 1) * 3600000).toISOString(),
        offset: 0,
        truncated: false,
      },
    ];
    return { id: name, subject, messages, settled: index === 2 };
  });
  function find(id: string) {
    return rows.find((r) => r.id === id)!;
  }
  function summary(row: (typeof rows)[number]) {
    const last = row.messages[0];
    return {
      id: row.id,
      subject: row.subject,
      starter: row.messages.at(-1)?.sender,
      lastActivityAt: last.createdAt,
      latestStatus: last.status,
      state: row.settled ? ("settled" as const) : ("open" as const),
      needsReply: !row.settled && last.status === "received",
    };
  }
  const drafts = new Map<string, string>();
  return {
    threads: {
      list: async ({ state, needsReply }) => ({
        items: rows
          .map(summary)
          .filter(
            (r) =>
              (!state || state === r.state) &&
              (needsReply === undefined || needsReply === r.needsReply),
          )
          .sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt)),
        nextCursor: null,
      }),
      get: async ({ threadId }) => ({
        ...summary(find(threadId)),
        receivedDigest: threadId,
      }),
      setSettled: async ({ threadId, settled }) => {
        find(threadId).settled = settled;
        return { settled };
      },
    },
    messages: {
      list: async ({ threadId }) => ({
        items: [...find(threadId).messages],
        nextCursor: null,
      }),
      reply: async ({ threadId, text, requestId }) => {
        const row = find(threadId);
        const last = row.messages[0];
        row.messages.unshift({
          ...last,
          id: requestId,
          sender: last.recipient,
          recipient: last.sender,
          body: text,
          status: "sent",
          createdAt: new Date().toISOString(),
        });
        return { id: requestId, status: "sent" as const };
      },
    },
    drafts: {
      create: async ({ threadId, text, requestId }) => {
        if (drafts.has(threadId))
          throw Object.assign(Error(), { code: "CONFLICT" });
        drafts.set(threadId, text);
        return { id: requestId, version: requestId };
      },
    },
  };
}
