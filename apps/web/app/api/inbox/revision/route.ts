import { sql } from "drizzle-orm";

import { scoped } from "@/lib/db";
import { identity } from "@/lib/workspace/session";
import {
  drafts,
  messages,
  notes,
  settlements,
} from "@letterdesk/database/schema";

export async function GET() {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  const revision = process.env.VERCEL_GIT_COMMIT_SHA;
  if (revision) {
    headers.set("X-Letterdesk-Revision", revision);
  }

  const who = await identity();
  if (!who) {
    return new Response(null, { status: 401, headers });
  }

  // Match inboxRevision's canonical UUID order and trailing line breaks.
  const { rows } = await scoped(who.tenant, (tx) =>
    tx.execute<{ revision: string }>(sql`
      with mail as (
        select string_agg(
          m.id::text || ':' || m.status || ':' ||
          coalesce(s.received_digest, '') || ':' ||
          coalesce(m.auto_settlement, '') || chr(10),
          '' order by m.id
        ) as lines
        from ${messages} m
        left join ${settlements} s
          on s.thread = m.thread and s.tenant_id = m.tenant_id
      ),

      snapshot as (
        select concat(
          (select lines from mail),
          (
            select string_agg('note:' || id::text || chr(10), '' order by id)
            from ${notes}
          ),
          (
            select string_agg('draft:' || version::text || chr(10), '' order by version)
            from ${drafts}
            where team_id = ${who.team ?? null}
          ),
          (
            select 'policy:' || version::text || chr(10)
            from decision_policies
          ),
          (
            select string_agg('metadata:' || version::text || chr(10), '' order by version)
            from thread_decisions
          )
        ) as content
      )

      select encode(sha256(convert_to(content, 'UTF8')), 'hex') as revision
      from snapshot
    `),
  );

  return new Response(rows[0].revision, { headers });
}
