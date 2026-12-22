import { and, eq, ne, or, sql } from "drizzle-orm";
import type { z } from "zod";
import {
  decisionJobs,
  draftRuns,
  draftSettings,
  drafts,
  messages,
} from "@/db/schema";
import { scoped, type Transaction } from "./db";
import { lockPolicy, policyFor } from "./decisions/store";
import { lockThread, unanswered } from "./reply-drafts";
import { clearAssessment } from "./settlement";
import type { inbound } from "./validation";

type Source = { thread: string; source: string };
export type InboxWork = {
  assessment?: Source;
  drafts: { id: string }[];
};

// Reconstruct work by provider ID after an interrupted import. Only IDs
// cross the durable workflow boundary, never the email body.
export async function pendingWork(
  tx: Transaction,
  providerId: string,
): Promise<InboxWork | undefined> {
  const [message] = await tx
    .select({ source: messages.id, thread: messages.thread })
    .from(messages)
    .where(
      and(eq(messages.providerId, providerId), eq(messages.status, "received")),
    );
  if (!message) return;

  const [job] = await tx
    .select({ status: decisionJobs.status })
    .from(decisionJobs)
    .where(eq(decisionJobs.source, message.source));
  const pending = await tx
    .select({ id: draftRuns.id })
    .from(draftRuns)
    .where(
      and(eq(draftRuns.source, message.source), eq(draftRuns.status, "queued")),
    );

  return {
    assessment: job?.status === "queued" ? message : undefined,
    drafts: pending,
  };
}

async function prepareDrafts(
  tx: Transaction,
  tenantId: string,
  message: Source,
) {
  const { thread, source } = message;
  if (!(await unanswered(tx, thread, source))) return;

  await tx.delete(drafts).where(eq(drafts.thread, thread));
  const enabled = await tx
    .select({
      settingsId: draftSettings.id,
      teamId: draftSettings.teamId,
      version: draftSettings.version,
    })
    .from(draftSettings)
    .where(eq(draftSettings.enabled, true));

  if (enabled.length) {
    await tx
      .insert(draftRuns)
      .values(
        enabled.map((settings) => ({ tenantId, ...message, ...settings })),
      );
  }
}

async function prepareDecisions(
  tx: Transaction,
  tenantId: string,
  message: Source,
) {
  const { source, thread } = message;
  const { config, version } = await policyFor(tx);
  const [previous] = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(and(eq(messages.thread, thread), ne(messages.id, source)))
    .limit(1);

  if (previous) await clearAssessment(tx, thread);
  const settle = !!previous && config.settle !== "off";
  const topic =
    config.topic !== "off" && config.tags.some((tag) => !tag.archived);
  const route = config.team !== "off" && config.routes.length > 0;
  if (!settle && !topic && !route && config.priority === "off") return;

  if (settle) {
    await tx
      .update(messages)
      .set({ autoSettlement: "checking" })
      .where(eq(messages.id, source));
  }

  await tx.insert(decisionJobs).values({
    ...message,
    tenantId,
    status: "queued",
    policy: version,
  });
}

/** Thread only within the same pair of mailboxes. Deduplicate in the same statement. */
export async function saveIncoming(tenant: string, m: z.infer<typeof inbound>) {
  return scoped(tenant, async (database) => {
    const parent = database
      .select({ thread: messages.thread })
      .from(messages)
      .where(
        and(
          eq(messages.internetId, m.parent ?? ""),
          or(
            and(
              eq(messages.sender, m.sender),
              eq(messages.recipient, m.recipient),
            ),
            and(
              eq(messages.sender, m.recipient),
              eq(messages.recipient, m.sender),
            ),
          ),
        ),
      )
      .limit(1);
    const [added] = await database
      .insert(messages)
      .values({
        tenantId: tenant,
        thread: m.parent
          ? sql`coalesce((${parent}),gen_random_uuid())`
          : sql`gen_random_uuid()`,
        providerId: m.id,
        internetId: m.messageId,
        sender: m.sender,
        recipient: m.recipient,
        subject: m.subject,
        body: m.text,
        status: "received",
        created_at: new Date(m.createdAt),
      })
      .onConflictDoNothing({
        target: [messages.tenantId, messages.providerId],
      })
      .returning({ source: messages.id, thread: messages.thread });

    if (added) {
      await lockPolicy(database, tenant);
      await lockThread(database, tenant, added.thread);
      await prepareDecisions(database, tenant, added);
      await prepareDrafts(database, tenant, added);
    }

    return pendingWork(database, m.id);
  });
}
