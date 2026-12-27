import { ORPCError } from "@orpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { decodeCursor, encodeCursor } from "@/lib/api/cursor";
import { scoped } from "@/lib/db";
import { asOwner } from "@/lib/workspace/audit";
import type { requireIdentity } from "@/lib/workspace/session";
import { rowDetails, securityRow } from "@letterdesk/database/audit";

type Member = Awaited<ReturnType<typeof requireIdentity>>;

export async function ownerSettings<T>(who: Member, read: () => Promise<T>) {
  try {
    return await asOwner(who, read);
  } catch (error) {
    if (error instanceof Error && error.message === "Forbidden") {
      throw new ORPCError("FORBIDDEN");
    }

    throw error;
  }
}

// Raw Drizzle queries return timestamp strings. Preserve the PostgreSQL
// microseconds for pagination separately from the validated Date.
const row = z
  .looseObject({ occurred_at: z.string().pipe(z.coerce.date()) })
  .pipe(securityRow.safeExtend({ cursor: z.iso.datetime() }));

const pageSize = 50;

export async function securityHistory(who: Member, before?: string) {
  const cursor = decodeCursor(before);
  const results = await scoped(who.tenant, (tx) =>
    tx.execute(sql`
      select e.*, to_char(e.occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor
      from public.security_history(
        current_setting('app.audit_session'), ${cursor?.time ?? null}::timestamptz, ${cursor?.id ?? null}::uuid
      ) e
      order by e.occurred_at desc, e.id desc
    `),
  );

  const rows = row.array().parse(results.rows);
  const last = rows[pageSize - 1];

  return {
    entries: rows.slice(0, pageSize).map((event) => ({
      id: event.id,
      time: event.cursor,
      actor: event.actor_kind,
      actorRef: event.actor_ref,
      action: rowDetails(event).action,
      target: event.target_kind,
      targetRef: event.target_ref,
      correlationId: event.correlation_id,
      outcome: event.outcome,
      count: event.affected_count,
      reason: event.reason,
    })),
    next: rows.length > pageSize ? encodeCursor(last.cursor, last.id) : null,
  };
}
