import { eq, getTableName, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import type { Client } from "pg";

import {
  instagramRoutes,
  inboxVersions,
  instagramProfiles,
  messages,
  settlements,
  decisionPolicies,
  threadDecisions,
  decisionJobs,
  decisionHistory,
  draftRuns,
  draftSettings,
} from "./schema";

// Check the server identity on both connections before trusting the ledger.
// A pooled runtime URL and direct migration URL must resolve to the same branch.
export async function assertProductionTarget(client: Client) {
  const { rows } = await client.query<{ matches: boolean }>(`
    select current_database() = 'letterdesk'
      and current_setting('neon.branch_id', true) = 'br-jolly-lab-bhlj2kfs' as matches
  `);

  if (!rows[0]?.matches) {
    throw Error("Unexpected production database or Neon branch");
  }
}

export async function verifyProjection(client: Client) {
  // Resolve every projected column without reading customer data.
  await drizzle(client)
    .select()
    .from(messages)
    .leftJoin(inboxVersions, sql`false`)
    .leftJoin(instagramRoutes, sql`false`)
    .leftJoin(instagramProfiles, sql`false`)
    .leftJoin(settlements, eq(messages.thread, settlements.thread))
    .leftJoin(decisionPolicies, sql`false`)
    .leftJoin(threadDecisions, sql`false`)
    .leftJoin(decisionJobs, sql`false`)
    .leftJoin(decisionHistory, sql`false`)
    .leftJoin(draftRuns, sql`false`)
    .leftJoin(draftSettings, sql`false`)
    .limit(0);
}

export async function verifyGrants(client: Client) {
  const tables = [
    instagramProfiles,
    instagramRoutes,
    inboxVersions,
    messages,
    settlements,
    decisionPolicies,
    threadDecisions,
    decisionJobs,
    decisionHistory,
    draftRuns,
    draftSettings,
  ].map(getTableName);

  // The migration owner cannot SET ROLE to the application login on Neon.
  const { rows } = await client.query<{ allowed: boolean }>(
    `
      select rolcanlogin and not rolsuper and not rolbypassrls
        and has_table_privilege(oid, 'channels', 'DELETE')
        and has_schema_privilege(oid, 'public', 'USAGE')
        and has_schema_privilege(oid, 'drizzle', 'USAGE')
        and has_column_privilege(oid, 'drizzle.__drizzle_migrations', 'hash', 'SELECT')
        and has_column_privilege(oid, 'drizzle.__drizzle_migrations', 'created_at', 'SELECT')
        and (select bool_and(has_table_privilege(r.oid, t, 'SELECT'))
             from unnest($1::text[]) as names(t)) as allowed
      from pg_roles r
      where rolname = 'letterdesk_runtime'
    `,
    [tables],
  );

  if (!rows[0]?.allowed) {
    throw Error("Missing or unsafe runtime grants");
  }
}
