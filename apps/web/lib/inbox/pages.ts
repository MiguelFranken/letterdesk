import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { Transaction } from "@/lib/db";
import type { Message } from "@/lib/inbox/mail";
import { messages, notes } from "@letterdesk/database/schema";

import { decodeCursor, encodeCursor } from "../api/cursor";
import { scoped } from "../db";

export const listInput = z.object({
  page: z.int().min(0).max(1_000_000),
  query: z.string().max(512),
  filters: z.object({
    status: z.enum(["open", "settled"]).optional(),
    channel: z.string().max(512).optional(),
    topic: z.string().max(128).optional(),
    priority: z.string().max(64).optional(),
  }),
});

export type ListInput = z.infer<typeof listInput>;
const pageSize = 40;

type Preview = Omit<Message, "created_at"> & {
  created_at: string;
  total: number;
  digest: string;
  closed: boolean;
  decisionPending: boolean;
  matches: number;
  historyVersion: string | null;
};

// Match against the complete mailbox before paging. Return only the last
// incoming message and latest preview, never the full bodies or private notes.
export async function previews(tx: Transaction, input: ListInput) {
  const { query, filters, page } = input;
  const search = query
    ? sql`having bool_or(
        strpos(lower(concat_ws(' ', m.sender, m.subject, m.body, '@' || p.username)),
               lower(${query})) > 0
      )`
    : undefined;

  const profiles = query
    ? sql`left join instagram_profiles p
          on p.sender = m.sender and m.recipient = 'instagram:' || p.account_id`
    : undefined;

  const condition = and(
    filters.channel ? sql`channel = ${filters.channel}` : undefined,
    filters.status ? sql`closed = ${filters.status === "settled"}` : undefined,
    filters.topic
      ? sql`coalesce(data->'topic'->>'value', 'none') = ${filters.topic}`
      : undefined,
    filters.priority
      ? sql`coalesce(data->'priority'->>'value', 'none') = ${filters.priority}`
      : undefined,
  );

  const { rows } = await tx.execute<Preview>(sql`
    with grouped as (
      select m.thread, count(*)::int as total, max(m.created_at) as activity,
        (array_agg(m.id order by m.created_at desc, m.id desc))[1] as latest,
        (array_agg(m.id order by m.created_at desc, m.id desc)
          filter (where m.status = 'received'))[1] as incoming,
        encode(sha256(convert_to(string_agg(m.id::text, ',' order by m.id)
          filter (where m.status = 'received'), 'UTF8')), 'hex') as digest
      from workspace_messages m
      ${profiles}
      group by m.thread
      ${search}
    ), summaries as (
      select g.*, coalesce(s.received_digest = g.digest, false) as closed,
        d.data, case when m.status = 'received' then m.recipient else m.sender end as channel
      from grouped g
      join workspace_messages m on m.id = g.latest
      left join workspace_settlements s on s.thread = g.thread
      left join thread_decisions d on d.thread = g.thread
      where g.incoming is not null
    ), ranked as (
      select *, row_number() over (partition by closed order by activity desc, latest desc) as position,
        count(*) over (partition by closed)::int as matches
      from summaries
      ${condition ? sql`where ${condition}` : undefined}
    )
    select m.id, m.thread, m.sender, m.recipient, m.subject, left(m.body, 200) as body,
      m.created_at, m.status, m.auto_settlement as "autoSettlement",
      (r.total = 1 and exists (
        select 1 from decision_jobs j
        where j.source = m.id and j.status in ('queued', 'running')
      )) as "decisionPending",
      r.closed, r.total, r.digest, r.matches, v.version as "historyVersion"
    from ranked r
    join workspace_messages m on m.id in (r.latest, r.incoming)
    left join inbox_versions v on v.scope = 'history:' || r.thread
    where r.position > ${page * pageSize} and r.position <= ${(page + 1) * pageSize}
    order by m.created_at desc, m.id desc
  `);

  return {
    rows,
    openCount: rows.find((row) => !row.closed)?.matches ?? 0,
    closedCount: rows.find((row) => row.closed)?.matches ?? 0,
    nextPage: rows.some((row) => row.matches > (page + 1) * pageSize)
      ? page + 1
      : null,
  };
}

export const historyInput = z.object({
  thread: z.uuid(),
  cursor: z.string().max(512).optional(),
});

export async function conversationPage(
  tenant: string,
  input: z.infer<typeof historyInput>,
) {
  const cursor = decodeCursor(input.cursor);

  return scoped(
    tenant,
    async (tx) => {
      const boundary = cursor
        ? sql`(${messages.created_at}, ${messages.id}) < (${cursor.time}::timestamptz, ${cursor.id}::uuid)`
        : undefined;

      const rows = await tx
        .select({
          id: messages.id,
          thread: messages.thread,
          sender: messages.sender,
          recipient: messages.recipient,
          subject: messages.subject,
          body: messages.body,
          status: messages.status,
          autoSettlement: messages.autoSettlement,
          created_at: messages.created_at,
          time: sql<string>`to_char(${messages.created_at} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        })
        .from(messages)
        .where(and(eq(messages.thread, input.thread), boundary))
        .orderBy(desc(messages.created_at), desc(messages.id))
        .limit(pageSize + 1);

      const last = rows[pageSize - 1];
      const privateNotes = cursor
        ? []
        : await tx
            .select({
              id: notes.id,
              thread: notes.thread,
              body: notes.body,
              author: notes.author,
              created_at: notes.created_at,
            })
            .from(notes)
            .where(eq(notes.thread, input.thread));

      return {
        messages: rows.slice(0, pageSize).map((row) => ({
          ...row,
          created_at: row.created_at.toISOString(),
        })),
        notes: privateNotes.map((row) => ({
          ...row,
          created_at: row.created_at.toISOString(),
        })),
        nextCursor:
          rows.length > pageSize ? encodeCursor(last.time, last.id) : null,
      };
    },
    "snapshot",
  );
}
