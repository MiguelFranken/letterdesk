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
        and not rolcreaterole and not rolcreatedb and not rolreplication
        and not has_schema_privilege(oid, 'public', 'CREATE')
        and not exists (select from pg_auth_members where member = r.oid)
        and not has_table_privilege(oid, 'public.security_audit_events',
          'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        and not has_table_privilege(oid, 'public.audit_salts',
          'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        and not has_table_privilege(oid, 'public.security_expiry_runs',
          'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        and not has_function_privilege(oid, 'public.expire_security_history()', 'EXECUTE')
        and (select bool_and(relrowsecurity and relforcerowsecurity and relowner <> r.oid
               and not has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
               and not has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))
             from pg_class c where c.oid in (
               'public.erasure_requests'::regclass, 'public.erased_deliveries'::regclass))
        and (select count(*) = 9 and bool_and(
               has_function_privilege(r.oid,p.oid,'EXECUTE') =
                 (proname in ('erasure_fenced','memory_review_pending',
                   'request_workspace_erasure','advance_workspace_erasure'))
               and proowner = 'letterdesk_eraser'::regrole
               and proconfig @> array['search_path=pg_catalog']
             )
             from pg_proc p where pronamespace = 'public'::regnamespace
               and proname in ('erasure_fenced','memory_review_pending',
                 'request_workspace_erasure','advance_workspace_erasure',
                 'remove_workspace','remove_correspondence','preview_conversation_erasure',
                 'erase_conversation','review_conversation_erasure'))
        and has_table_privilege(oid, 'public.learning_contexts', 'SELECT')
        and has_table_privilege(oid, 'public.learning_contexts', 'INSERT')
        and has_table_privilege(oid, 'public.learning_contexts', 'DELETE')
        and not has_any_column_privilege(oid, 'public.security_audit_events',
          'SELECT,INSERT,UPDATE,REFERENCES')
        and not has_any_column_privilege(oid, 'public.audit_salts',
          'SELECT,INSERT,UPDATE,REFERENCES')
        and (select bool_and(relrowsecurity and relforcerowsecurity and relowner <> r.oid)
             from pg_class where oid in ('public.security_audit_events'::regclass, 'public.audit_salts'::regclass))
        and (select count(*) = 8 and bool_and(
               has_function_privilege(r.oid,p.oid,'EXECUTE') =
                 (proname in ('security_history','deny_erasure','deny_access','deny_scope'))
               and proowner = 'letterdesk_auditor'::regrole
               and proconfig @> array['search_path=pg_catalog']
             )
             from pg_proc p where pronamespace = 'public'::regnamespace
               and proname in ('security_history','deny_erasure','deny_access','deny_scope',
                 'audit_member','audit_mutation','audit_erasure','append_security_event'))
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
