import { and, eq, inArray } from "drizzle-orm";
import { automations, runs, drafts } from "@/db/schema";
import { lockThread, unanswered } from "./reply-drafts";
import type { Transaction } from "./db";
type InboxEvent = {
  trigger: "message.received";
  channel: string;
  thread: string;
  source: string;
};
export async function enqueue(
  tx: Transaction,
  tenantId: string,
  event: InboxEvent,
) {
  const { thread, source, trigger, channel } = event;
  await lockThread(tx, tenantId, thread);
  if (!(await unanswered(tx, thread, source))) return;
  await tx.delete(drafts).where(eq(drafts.thread, thread));
  const rules = await tx
    .select()
    .from(automations)
    .where(
      and(
        eq(automations.enabled, true),
        eq(automations.trigger, trigger),
        inArray(automations.channel, ["all", channel]),
      ),
    );
  if (rules.length)
    await tx
      .insert(runs)
      .values(
        rules.map(({ id, teamId, version }) => ({
          tenantId,
          teamId,
          rule: id,
          version,
          source,
          thread,
        })),
      )
      .onConflictDoNothing();
}
