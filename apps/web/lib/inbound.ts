import { and, eq, or, sql } from "drizzle-orm";
import { messages } from "@/db/schema";
import { scoped } from "./db";
import { inbound } from "./validation";
import type { z } from "zod";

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
    await database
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
      });
  });
}
