import { ORPCError } from "@orpc/server";
import { and, sql } from "drizzle-orm";

import { scoped } from "@/lib/db";
import type { LetterdeskClient } from "@letterdesk/api-contract";

import { decodeCursor, encodeCursor } from "./cursor";

type ListThreads = LetterdeskClient["threads"]["list"];
type ListMessages = LetterdeskClient["messages"]["list"];
type Summary = Awaited<ReturnType<LetterdeskClient["threads"]["get"]>>;
type Message = Awaited<ReturnType<ListMessages>>["items"][number];

const timestampFormat = 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"';
const chunkSize = 12_000;

const needsReply = sql`state = 'open' and effective = 'received'`;

function threadFilters(input: Parameters<ListThreads>[0]) {
  const after = decodeCursor(input.cursor);
  const filters = and(
    after
      ? sql`(activity, id) < (${after.time}::timestamptz, ${after.id}::uuid)`
      : undefined,
    input.state ? sql`state = ${input.state}` : undefined,
    input.needsReply === undefined
      ? undefined
      : sql`(${needsReply}) = ${input.needsReply}`,
  );

  return filters ? sql`where ${filters}` : undefined;
}

export async function listThreads(
  tenant: string,
  input: Parameters<ListThreads>[0],
  threadId?: string,
) {
  const limit = input.limit ?? 20;
  const byThread = threadId ? sql`where thread = ${threadId}` : undefined;
  const filters = threadFilters(input);

  // A failed send is displayed as the latest status but leaves the
  // preceding customer request actionable.
  const { rows } = await scoped(tenant, (tx) =>
    tx.execute<Summary>(sql`
      with grouped as (
        select
          thread as id,
          max(created_at) as activity,
          (array_agg(status order by created_at desc, id desc))[1] as latest,
          (array_agg(status order by created_at desc, id desc)
            filter (where status <> 'failed'))[1] as effective,
          string_agg(id::text, ',' order by id)
            filter (where status = 'received') as received_ids
        from workspace_messages
        ${byThread}
        group by thread
      ),

      digests as (
        select id, activity, latest, effective,
               encode(sha256(convert_to(received_ids, 'UTF8')), 'hex') as digest
        from grouped
        where received_ids is not null
      ),

      states as (
        select
          d.*,
          case
            when s.received_digest = d.digest then 'settled'
            else 'open'
          end as state
        from digests d
        left join workspace_settlements s on s.thread = d.id
      )

      select
        id,
        (
          select subject
          from workspace_messages
          where thread = states.id
          order by created_at desc, id desc
          limit 1
        ) as subject,
        to_char(activity at time zone 'UTC', ${timestampFormat}) as "lastActivityAt",
        latest as "latestStatus",
        state,
        digest as "receivedDigest",
        ${needsReply} as "needsReply"
      from states
      ${filters}
      order by activity desc, id desc
      limit ${limit + 1}
    `),
  );

  const items = rows.slice(0, limit);
  const last = items.at(-1);
  const nextCursor =
    last && rows.length > limit
      ? encodeCursor(last.lastActivityAt, last.id)
      : null;

  return { items, nextCursor };
}

export async function history(
  tenant: string,
  input: Parameters<ListMessages>[0],
) {
  const after = decodeCursor(input.cursor);
  const limit = Math.min(input.limit ?? 20, 20);

  // Include the cursor row only when resuming an unfinished body.
  const comparison = after?.offset ? sql`<=` : sql`<`;
  const boundary = after
    ? sql`and (created_at, id) ${comparison} (${after.time}::timestamptz, ${after.id}::uuid)`
    : undefined;

  const { rows } = await scoped(tenant, (tx) =>
    tx.execute<Message>(sql`
      with page as (
        select
          id, status, sender, recipient, subject, created_at,
          concat_ws(${"\n\n"}, body, signature) as body,
          case
            when id = ${after?.id ?? null}::uuid then ${after?.offset ?? 0}::int
            else 0
          end as pos
        from workspace_messages
        where thread = ${input.threadId}
          ${boundary}
        order by created_at desc, id desc
        limit ${limit + 1}
      )

      select
        id, status, sender, recipient, subject,
        to_char(created_at at time zone 'UTC', ${timestampFormat}) as "createdAt",
        substring(body from pos + 1 for ${chunkSize}) as body,
        pos as "offset",
        length(body) > pos + ${chunkSize} as truncated
      from page
      order by created_at desc, id desc
    `),
  );

  if (!rows.length && !after) {
    throw new ORPCError("NOT_FOUND");
  }

  // Finish all chunks of one message before exposing older messages.
  const items: Array<Message> = [];
  for (const message of rows) {
    items.push(message);
    if (message.truncated || items.length === limit) {
      break;
    }
  }

  const last = items.at(-1);
  if (!last || (!last.truncated && rows.length === items.length)) {
    return { items, nextCursor: null };
  }

  const offset = last.truncated ? last.offset + chunkSize : 0;

  return { items, nextCursor: encodeCursor(last.createdAt, last.id, offset) };
}
