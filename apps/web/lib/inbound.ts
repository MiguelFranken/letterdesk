import { start } from "workflow/api";
import { checkConversation } from "./check-conversation";
import { clearAssessment } from "./settlement";
import { lockThread } from "./reply-drafts";
import { enqueue } from "./automation-events";
import { and, eq, or, sql } from "drizzle-orm";
import { messages, runs } from "@/db/schema";
import { scoped } from "./db";
import { inbound } from "./validation";
import type { z } from "zod";

/** Thread only within the same pair of mailboxes. Deduplicate in the same statement. */
export async function saveIncoming(tenant: string, m: z.infer<typeof inbound>) {
  const { jobs, followUp } = await scoped(tenant, async (database) => {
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
    let followUp;
    if (added) {
      if (m.parent) {
        await lockThread(database, tenant, added.thread);
        const [previous] = await database
          .select({ id: messages.id })
          .from(messages)
          .where(
            and(
              eq(messages.thread, added.thread),
              sql`${messages.id} <> ${added.source}`,
            ),
          )
          .limit(1);
        if (previous) {
          await clearAssessment(database, added.thread);
          await database
            .update(messages)
            .set({ autoSettlement: "checking" })
            .where(eq(messages.id, added.source));
          followUp = added;
        }
      }
      await enqueue(database, tenant, {
        ...added,
        trigger: "message.received",
        channel: "resend",
      });
    }
    const jobs = await database
      .select({ id: runs.id })
      .from(runs)
      .innerJoin(messages, eq(messages.id, runs.source))
      .where(and(eq(messages.providerId, m.id), eq(runs.status, "queued")));
    return { jobs, followUp };
  });
  if (followUp) {
    try {
      await start(checkConversation, [
        tenant,
        followUp.thread,
        followUp.source,
      ]);
    } catch {
      console.warn("Could not schedule settlement assessment");
    }
  }
  return jobs;
}
