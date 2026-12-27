import { waitUntil } from "@vercel/functions";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import type { z } from "zod";

import {
  decisionJobs,
  draftRuns,
  draftSettings,
  drafts,
  messages,
} from "@letterdesk/database/schema";

import { scoped } from "../db";
import type { Transaction } from "../db";
import { lockPolicy, policyFor } from "../decisions/store";
import { cancelDraft } from "../drafts/session";
import type { Superseded } from "../drafts/session";
import { latestInbound, lockThread } from "../drafts/store";
import { clearAssessment } from "./settlement";
import type { inbound } from "./validation";

type Source = { thread: string; source: string };
export type InboxWork = {
  assessment?: Source;
  drafts: Array<{ id: string }>;
};

// Reconstruct work by provider ID after an interrupted import. Only IDs
// cross the durable workflow boundary, never the email body.
export async function pendingWork(
  tx: Transaction,
  providerId: string,
): Promise<InboxWork | undefined> {
  const rows = await tx
    .select({
      source: messages.id,
      thread: messages.thread,
      job: decisionJobs.status,
      draft: draftRuns.id,
    })
    .from(messages)
    .leftJoin(decisionJobs, eq(decisionJobs.source, messages.id))
    .leftJoin(
      draftRuns,
      and(eq(draftRuns.source, messages.id), eq(draftRuns.status, "queued")),
    )
    .where(
      and(eq(messages.providerId, providerId), eq(messages.status, "received")),
    );

  if (!rows.length) {
    return;
  }

  const { source, thread, job } = rows[0];

  return {
    assessment: job === "queued" ? { source, thread } : undefined,
    drafts: rows.flatMap(({ draft }) => (draft ? [{ id: draft }] : [])),
  };
}

export async function erasedDelivery(
  tx: Transaction,
  tenant: string,
  providerId: string,
) {
  const { rows } = await tx.execute<{ erased: boolean }>(
    sql`select public.erasure_fenced(${tenant}, null, ${providerId}) as erased`,
  );

  return rows[0].erased;
}

type InboxEvent = "conversation.created" | "message.received";
type Context = {
  tx: Transaction;
  tenantId: string;
  message: Source;
  first: boolean;
  work: InboxWork;
  superseded: Array<Superseded>;
};

type Handler = (context: Context) => Promise<void>;

// Handlers share the insert transaction. Queue durable jobs here and leave
// external calls to processInbox after commit.
const handlers: Record<InboxEvent, Array<Handler>> = {
  "conversation.created": [prepareDecisions],
  "message.received": [prepareFollowUp, prepareDrafts],
};

async function publish(event: InboxEvent, context: Context) {
  for (const handle of handlers[event]) {
    await handle(context);
  }
}

async function prepareFollowUp(context: Context) {
  if (context.first) {
    return;
  }

  await clearAssessment(context.tx, context.message.thread);
  await prepareDecisions(context);
}

// Webhooks can arrive out of order or share a timestamp. Preserve the
// provider message as the replay key but draft against the newest DM.
async function draftTarget(tx: Transaction, { thread, source }: Source) {
  const latest = await latestInbound(tx, thread);
  if (!latest || latest === source) {
    return latest;
  }

  const [incoming] = await tx
    .select({
      recipient: messages.recipient,
      answered: sql<boolean>`exists (
      select 1 from workspace_messages reply
      where reply.thread = ${messages.thread} and reply.status in ('sent', 'pending')
        and (reply.created_at, reply.id) > (${messages.created_at}, ${messages.id})
    )`,
    })
    .from(messages)
    .where(eq(messages.id, source));

  if (incoming.recipient.startsWith("instagram:") && !incoming.answered) {
    return latest;
  }
}

async function prepareDrafts({
  tx,
  tenantId,
  message,
  first,
  work,
  superseded,
}: Context) {
  const { thread, source } = message;
  const target = first ? source : await draftTarget(tx, message);
  if (!target) {
    return;
  }

  if (!first) {
    // Revoke tool access and publication rights before queuing the replacement.
    const previous = await tx
      .update(draftRuns)
      .set({ status: "skipped", finished: new Date() })
      .where(
        and(
          eq(draftRuns.thread, thread),
          inArray(draftRuns.status, ["queued", "running"]),
        ),
      )
      .returning({ id: draftRuns.id, session: draftRuns.session });

    superseded.push(...previous);
    await tx.delete(drafts).where(eq(drafts.thread, thread));
  }

  const enabled = await tx
    .select({
      settingsId: draftSettings.id,
      teamId: draftSettings.teamId,
      version: draftSettings.version,
    })
    .from(draftSettings)
    .where(eq(draftSettings.enabled, true));

  if (enabled.length) {
    work.drafts = await tx
      .insert(draftRuns)
      .values(
        enabled.map((settings) => ({
          tenantId,
          ...message,
          target,
          ...settings,
        })),
      )
      .returning({ id: draftRuns.id });
  }
}

async function prepareDecisions({
  tx,
  tenantId,
  message,
  first,
  work,
}: Context) {
  const { source } = message;
  const { config, version } = await policyFor(tx);
  const settle = !first && config.settle !== "off";
  const topic =
    config.topic !== "off" && config.tags.some((tag) => !tag.archived);

  if (!settle && !topic && config.priority === "off") {
    return;
  }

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

  work.assessment = message;
}

/** Thread only within the same pair of mailboxes. Deduplicate in the same statement. */
export async function saveIncoming(tenant: string, m: z.infer<typeof inbound>) {
  const superseded: Array<Superseded> = [];
  const work = await scoped(tenant, async (database) => {
    if (await erasedDelivery(database, tenant, m.id)) {
      return;
    }

    const direct = m.recipient.startsWith("instagram:");
    if (direct) {
      // Serialize the first two DMs even before a thread UUID exists.
      await lockThread(database, tenant, m.recipient + "/" + m.sender);
    }

    const parent = database
      .select({ thread: messages.thread })
      .from(messages)
      .where(
        and(
          direct
            ? eq(messages.status, "received")
            : eq(messages.internetId, m.parent ?? ""),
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

    // Returning this fallback UUID tells us the parent lookup missed,
    // including orphan replies, without another query.
    const newThread = crypto.randomUUID();
    const [added] = await database
      .insert(messages)
      .values({
        tenantId: tenant,
        thread:
          direct || m.parent
            ? sql`coalesce((${parent}),${newThread}::uuid)`
            : newThread,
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

    if (!added) {
      return pendingWork(database, m.id);
    }

    await lockPolicy(database, tenant);
    const first = added.thread === newThread;
    if (!first) {
      await lockThread(database, tenant, added.thread);
    }

    const context: Context = {
      tx: database,
      tenantId: tenant,
      message: added,
      first,
      work: { drafts: [] },
      superseded,
    };

    if (first) {
      await publish("conversation.created", context);
    }

    await publish("message.received", context);

    return context.work;
  });

  // Never cancel a session if the incoming transaction rolls back.
  for (const previous of superseded) {
    if (previous.session) {
      waitUntil(cancelDraft(tenant, previous));
    }
  }

  return work;
}
