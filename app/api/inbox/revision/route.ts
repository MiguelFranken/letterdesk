import { identity } from "@/lib/session";
import { scoped } from "@/lib/db";
import { sql } from "drizzle-orm";
import { messages, notes, settlements } from "@/db/schema";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const who = await identity();
  if (!who) return new Response(null, { status: 401, headers });
  // Match inboxRevision's canonical UUID order and trailing line breaks.
  // Only one digest crosses the database connection, including for large inboxes.
  const { rows } = await scoped(who.tenant, (tx) =>
    tx.execute<{ revision: string }>(sql`
  select encode(sha256(convert_to(
    coalesce((select string_agg(m.id::text || ':' || m.status || ':' || coalesce(s.received_digest,'') || chr(10), '' order by m.id)
      from ${messages} m left join ${settlements} s on s.thread=m.thread and s.tenant_id=m.tenant_id),'')
    || coalesce((select string_agg('note:' || n.id::text || chr(10), '' order by n.id) from ${notes} n),''),
    'UTF8')), 'hex') as revision
 `),
  );
  return new Response(rows[0].revision, { headers });
}
