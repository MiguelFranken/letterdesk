import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";

import { defaults } from "@letterdesk/database/policy";
import type { Policy } from "@letterdesk/database/policy";
import {
  decisionPolicies,
  threadDecisions,
  decisionJobs,
  messages,
} from "@letterdesk/database/schema";

import type { Transaction } from "../db";
import type { Metadata } from "./types";

export async function policyFor(tx: Transaction) {
  const [p] = await tx.select().from(decisionPolicies);
  if (!p) {
    return { config: defaults, version: null };
  }

  const { topic, priority, settle, tags, zone } = p.config;

  return {
    config: { topic, priority, settle, tags, zone },
    version: p.version,
  };
}

export async function metadata(tx: Transaction, thread: string) {
  const [row] = await tx
    .select()
    .from(threadDecisions)
    .where(eq(threadDecisions.thread, thread));

  return { version: row?.version ?? null, data: row?.data ?? {} };
}

export async function catalog(tx: Transaction, threads?: Array<string>) {
  const { config, version } = await policyFor(tx);
  const records = await tx
    .select()
    .from(threadDecisions)
    .where(threads && inArray(threadDecisions.thread, threads));

  return {
    version,
    tags: config.tags.map(({ id, name, color, archived }) => ({
      id,
      name,
      color,
      archived,
    })),
    records: Object.fromEntries(
      records.map(({ thread, data, version }) => [thread, { version, data }]),
    ),
  };
}

export async function saveMetadata(
  tx: Transaction,
  tenantId: string,
  thread: string,
  data: Metadata,
) {
  const version = crypto.randomUUID();
  await tx
    .insert(threadDecisions)
    .values({ tenantId, thread, data, version })
    .onConflictDoUpdate({
      target: [threadDecisions.tenantId, threadDecisions.thread],
      set: { version, data },
    });
}

export async function invalidate(tx: Transaction, thread: string) {
  await tx
    .update(decisionJobs)
    .set({ status: "superseded" })
    .where(
      and(
        eq(decisionJobs.thread, thread),
        inArray(decisionJobs.status, ["queued", "running", "scheduled"]),
      ),
    );

  await clearSuggestions(tx, thread);
}

// A policy edit can invalidate thousands of suggestions. Keep manual clears
// (value: null) and applied decisions, and only rotate affected versions.
function clearSuggestions(tx: Transaction, thread?: string) {
  const { data } = threadDecisions;

  return tx
    .update(threadDecisions)
    .set({
      version: sql`gen_random_uuid()`,
      data: sql`(
        select coalesce(jsonb_object_agg(key, value - 'suggestion'), '{}'::jsonb)
        from jsonb_each(${data})
        where not (value ? 'suggestion') or value ? 'by'
      )`,
    })
    .where(
      and(
        thread ? eq(threadDecisions.thread, thread) : undefined,
        sql`${data} @? '$.*.suggestion'`,
      ),
    );
}

export async function replacePolicy(
  tx: Transaction,
  tenantId: string,
  config: Policy,
) {
  const version = crypto.randomUUID();
  await tx
    .insert(decisionPolicies)
    .values({ tenantId, config, version })
    .onConflictDoUpdate({
      target: decisionPolicies.tenantId,
      set: { config, version },
    });

  await tx
    .update(decisionJobs)
    .set({ status: "superseded" })
    .where(inArray(decisionJobs.status, ["queued", "running", "scheduled"]));

  await tx
    .update(messages)
    .set({ autoSettlement: null })
    .where(isNotNull(messages.autoSettlement));

  await clearSuggestions(tx);

  return version;
}

// Coordinate configuration edits with all decision writers, including the first policy insert.
export async function lockPolicy(
  tx: Transaction,
  tenant: string,
  exclusive = false,
) {
  const key = "decisions:" + tenant;
  await tx.execute(
    exclusive
      ? sql`select pg_advisory_xact_lock(hashtextextended(${key},0))`
      : sql`select pg_advisory_xact_lock_shared(hashtextextended(${key},0))`,
  );
}
