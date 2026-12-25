import { and, desc, eq, ne, sql } from "drizzle-orm";

import { drafts, messages } from "@letterdesk/database/schema";

import type { Transaction } from "../db";
import { replyInput } from "../inbox/validation";

export type ReplyDraft = Pick<
  typeof drafts.$inferSelect,
  "id" | "thread" | "source" | "version" | "body" | "editedBy"
>;

export async function lockThread(
  tx: Transaction,
  tenant: string,
  thread: string,
) {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${tenant + thread},0))`,
  );
}

export async function latestInbound(tx: Transaction, thread: string) {
  const [last] = await tx
    .select({ id: messages.id, status: messages.status })
    .from(messages)
    .where(and(eq(messages.thread, thread), ne(messages.status, "failed")))
    .orderBy(desc(messages.created_at), desc(messages.id))
    .limit(1);

  return last?.status === "received" ? last.id : undefined;
}

export async function unanswered(
  tx: Transaction,
  thread: string,
  source: string,
) {
  return (await latestInbound(tx, thread)) === source;
}

// A suggestion is never mail. Callers may only add one for the latest unanswered message.
export async function addReplyDraft(
  tx: Transaction,
  tenantId: string,
  teamId: string,
  thread: string,
  source: string,
  text: string,
) {
  const body = replyInput.shape.text.parse(text);
  await lockThread(tx, tenantId, thread);
  if (!(await unanswered(tx, thread, source))) {
    return;
  }

  const added = await tx
    .insert(drafts)
    .values({ tenantId, teamId, thread, source, body })
    .onConflictDoNothing()
    .returning({ id: drafts.id, version: drafts.version });

  return added[0];
}
