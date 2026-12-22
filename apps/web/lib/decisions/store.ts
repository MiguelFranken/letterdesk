import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import {
  decisionPolicies,
  threadDecisions,
  decisionJobs,
  messages,
} from "@/db/schema";
import type { Transaction } from "../db";
import { defaults, type Policy } from "./policy";
import { fields, type Metadata } from "./types";

export async function policyFor(tx: Transaction) {
  const [p] = await tx.select().from(decisionPolicies);
  if (!p) return { config: defaults, version: null };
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

export async function catalog(tx: Transaction) {
  const { config, version } = await policyFor(tx);
  const records = await tx.select().from(threadDecisions);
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
  const { data } = await metadata(tx, thread);
  if (clearSuggestions(data))
    await tx
      .update(threadDecisions)
      .set({ data, version: crypto.randomUUID() })
      .where(eq(threadDecisions.thread, thread));
}

function clearSuggestions(data: Metadata) {
  let changed = false;
  for (const field of fields) {
    const item = data[field];
    if (!item?.suggestion) continue;
    changed = true;
    delete item.suggestion;
    if (!item.by) delete data[field];
  }
  return changed;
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
  for (const { data, thread } of await tx
    .select()
    .from(threadDecisions)
    .for("update")) {
    if (clearSuggestions(data)) await saveMetadata(tx, tenantId, thread, data);
  }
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
