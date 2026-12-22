import { sql } from "drizzle-orm";
import { ORPCError } from "@orpc/server";
import { z } from "zod";
import { scoped } from "@/lib/db";
import type { LetterdeskClient } from "@letterdesk/api-contract";
type List = Parameters<LetterdeskClient["threads"]["list"]>[0];
type History = Parameters<LetterdeskClient["messages"]["list"]>[0];
function cursor(value?: string) {
  if (!value) return null;
  try {
    return z
      .tuple([
        z.iso.datetime({ offset: true }),
        z.uuid(),
        z.number().int().min(0).max(4000000),
      ])
      .parse(JSON.parse(Buffer.from(value, "base64url").toString()));
  } catch {
    throw new ORPCError("BAD_REQUEST");
  }
}
function encode(time: string, id: string, offset = 0) {
  return Buffer.from(JSON.stringify([time, id, offset])).toString("base64url");
}
type Summary = Awaited<ReturnType<LetterdeskClient["threads"]["get"]>>;
export async function listThreads(
  tenant: string,
  input: List,
  id?: string,
  includeStarter = false,
) {
  const after = cursor(input.cursor),
    limit = input.limit ?? 20;
  const { rows } = await scoped(tenant, (tx) =>
    tx.execute<Summary & { stamp: string; starter?: string }>(sql`
 with grouped as (
 select thread as id,max(created_at) as activity,
 (array_agg(status order by created_at desc,id desc))[1] as "latestStatus",
 (array_agg(status order by created_at desc,id desc) filter(where status!='failed'))[1] as effective,
 encode(sha256(convert_to(string_agg(id::text,',' order by id) filter(where status='received'),'UTF8')),'hex') as "receivedDigest"
 from workspace_messages ${id ? sql`where thread=${id}` : sql.raw("")}
 group by thread having bool_or(status='received')
 ), states as (
 select g.*,case when s.received_digest=g."receivedDigest" then 'settled' else 'open' end as state
 from grouped g left join workspace_settlements s on s.thread=g.id
 )
 select id,
 ${includeStarter ? sql`(select sender from workspace_messages where thread=states.id and status='received' order by created_at,id limit 1) as starter,` : sql.raw("")}
 (select subject from workspace_messages where thread=states.id order by created_at desc,id desc limit 1) as subject,
 to_char(activity at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as stamp,
 "latestStatus",state,"receivedDigest",state='open' and effective='received' as "needsReply"
 from states where true
 ${after ? sql`and (activity,id)<(${after[0]}::timestamptz,${after[1]}::uuid)` : sql.raw("")}
 ${input.state ? sql`and state=${input.state}` : sql.raw("")}
 ${input.needsReply === undefined ? sql.raw("") : sql`and (state='open' and effective='received')=${input.needsReply}`}
 order by activity desc,id desc limit ${limit + 1}`),
  );
  const last = rows[limit - 1];
  return {
    items: rows
      .slice(0, limit)
      .map(({ stamp, ...item }) => ({ ...item, lastActivityAt: stamp })),
    nextCursor: rows.length > limit ? encode(last.stamp, last.id) : null,
  };
}
export async function history(tenant: string, input: History) {
  const after = cursor(input.cursor),
    limit = Math.min(input.limit ?? 20, 20);
  const { rows } = await scoped(tenant, (tx) =>
    tx.execute<{
      id: string;
      status: Summary["latestStatus"];
      sender: string;
      recipient: string;
      subject: string;
      body: string;
      createdAt: string;
      offset: number;
      truncated: boolean;
    }>(sql`
 select id,status,sender,recipient,subject,to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "createdAt",
 substring(body from pos+1 for 12000) as body,pos as "offset",length(body)>pos+12000 as truncated
 from (select *,case when id=${after?.[1] ?? null}::uuid then ${after?.[2] ?? 0}::int else 0 end pos
 from workspace_messages where thread=${input.threadId}
 ${after ? sql`and (created_at,id) ${after[2] ? sql.raw("<=") : sql.raw("<")} (${after[0]}::timestamptz,${after[1]}::uuid)` : sql.raw("")}
 order by created_at desc,id desc limit ${limit + 1}) page order by created_at desc,id desc`),
  );
  if (!rows.length && !after) throw new ORPCError("NOT_FOUND");
  const cut = rows.findIndex((r) => r.truncated);
  const items = rows.slice(0, cut < 0 ? limit : Math.min(limit, cut + 1)),
    last = items.at(-1);
  return {
    items,
    nextCursor:
      last && (last.truncated || rows.length > items.length)
        ? encode(
            last.createdAt,
            last.id,
            last.truncated ? last.offset + 12000 : 0,
          )
        : null,
  };
}
