import { configured } from "@/lib/team-memory";
import { and, desc, eq, sql } from "drizzle-orm";
import { drafts, messages, settlements, apiReceipts } from "@/db/schema";
import { receivedDigest } from "@/lib/revision";
import { scoped, type Transaction } from "@/lib/db";
import { subjectLine } from "@/lib/mail";
import { replyInput } from "@/lib/validation";
import { active } from "@/lib/channels/resend";
import { lockThread, unanswered, addReplyDraft } from "@/lib/reply-drafts";
import { start } from "workflow/api";
import { seal } from "@/lib/vault";
import { deliver } from "@/lib/process";
import { z } from "zod";
import { ORPCError } from "@orpc/server";
import type { Actor } from "./access";
import { createHash } from "node:crypto";

async function insertReply(
  tx: Transaction,
  tenant: string,
  thread: string,
  id: string,
  text: string,
  config: { address: string },
  source?: string,
) {
  const input = replyInput.parse({ thread, text, id });

  const [m] = await tx
    .select({
      source: messages.id,
      sender: messages.sender,
      subject: messages.subject,
    })
    .from(messages)
    .where(
      and(
        eq(messages.thread, input.thread),
        eq(messages.recipient, config.address),
        eq(messages.status, "received"),
      ),
    )
    .orderBy(desc(messages.created_at), desc(messages.id))
    .limit(1);
  if (!m) throw new ORPCError("NOT_FOUND", { message: "Unknown thread" });
  if (source && m.source !== source) throw new ORPCError("CONFLICT");
  const queued = await tx
    .insert(messages)
    .values({
      tenantId: tenant,
      id: input.id,
      thread: input.thread,
      sender: config.address,
      recipient: m.sender,
      subject: subjectLine(m.subject),
      body: input.text,
      status: "pending",
    })
    .onConflictDoNothing()
    .returning({ id: messages.id });
  if (queued.length) await tx.delete(drafts).where(eq(drafts.thread, thread));

  return queued;
}
async function dispatch(
  tenant: string,
  version: string,
  id: string,
  learning?: string,
) {
  try {
    await start(
      deliver,
      learning ? [tenant, version, id, learning] : [tenant, version, id],
    );
  } catch {
    await scoped(tenant, (tx) =>
      tx
        .update(messages)
        .set({ status: "failed" })
        .where(and(eq(messages.id, id), eq(messages.status, "pending"))),
    );
  }
}
export async function queueReply(
  tenant: string,
  thread: string,
  id: string,
  content: string | { team: string; version: string },
  source?: string,
  learning?: { team: string; draft?: string },
) {
  const { config, version } = await active(tenant);
  const context =
    learning && configured()
      ? seal(tenant, "learn:" + id, learning)
      : undefined;
  const inserted = await scoped(tenant, async (tx) => {
    await lockThread(tx, tenant, z.uuid().parse(thread));
    let text: string;
    if (typeof content === "string") text = content;
    else {
      const [saved] = await tx
        .select()
        .from(drafts)
        .where(
          and(
            eq(drafts.thread, thread),
            eq(drafts.teamId, content.team),
            eq(drafts.version, content.version),
            eq(drafts.id, id),
          ),
        )
        .for("update");
      if (!saved || !(await unanswered(tx, thread, saved.source)))
        throw Error("Draft changed");
      text = saved.body;
    }
    return insertReply(tx, tenant, thread, id, text, config, source);
  });
  if (inserted.length) await dispatch(tenant, version, id, context);
}
export async function settle(
  tenant: string,
  thread: string,
  settled: boolean,
  digest: string,
) {
  return await scoped(tenant, async (tx) => {
    await lockThread(tx, tenant, thread);
    const rows = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.thread, thread), eq(messages.status, "received")));
    if (!rows.length) return false;
    if (receivedDigest(rows.map((m) => m.id)) !== digest) return false;
    if (settled)
      await tx
        .insert(settlements)
        .values({ tenantId: tenant, thread, receivedDigest: digest })
        .onConflictDoUpdate({
          target: [settlements.tenantId, settlements.thread],
          set: { receivedDigest: digest, settledAt: new Date() },
        });
    else
      await tx
        .delete(settlements)
        .where(
          and(
            eq(settlements.thread, thread),
            eq(settlements.receivedDigest, digest),
          ),
        );
    return true;
  });
}
type Write = {
  threadId: string;
  sourceId: string;
  requestId: string;
  text: string;
};
async function record(who: Actor, input: Write, kind: "draft" | "reply") {
  const { tenant, team, actor } = who;
  const { requestId, threadId: thread, sourceId, text } = input;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([kind, team, thread, sourceId, text]))
    .digest("hex");
  const connector = kind === "reply" ? await active(tenant) : null;
  const result = await scoped(tenant, async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${actor + requestId},2))`,
    );
    const [old] = await tx
      .select()
      .from(apiReceipts)
      .where(
        and(eq(apiReceipts.actor, actor), eq(apiReceipts.requestId, requestId)),
      );
    if (old) {
      if (old.fingerprint !== fingerprint) throw new ORPCError("CONFLICT");
      return { ...old.result, fresh: false };
    }
    await lockThread(tx, tenant, thread);
    let saved: { id: string; version?: string };
    if (connector) {
      if (!(await unanswered(tx, thread, sourceId)))
        throw new ORPCError("CONFLICT");
      const id = crypto.randomUUID();
      if (
        !(
          await insertReply(
            tx,
            tenant,
            thread,
            id,
            text,
            connector.config,
            sourceId,
          )
        ).length
      )
        throw new ORPCError("CONFLICT");
      saved = { id };
    } else {
      if (!(await addReplyDraft(tx, tenant, team, thread, sourceId, text)))
        throw new ORPCError("CONFLICT");
      [saved] = await tx
        .select({ id: drafts.id, version: drafts.version })
        .from(drafts)
        .where(and(eq(drafts.teamId, team), eq(drafts.thread, thread)));
    }
    await tx.insert(apiReceipts).values({
      tenantId: tenant,
      actor,
      requestId,
      fingerprint,
      result: saved,
    });
    return { ...saved, fresh: true };
  });
  if (connector && result.fresh)
    await dispatch(tenant, connector.version, result.id);
  return result;
}
export async function suggest(who: Actor, input: Write) {
  const { id, version } = await record(who, input, "draft");
  return { id, version: version! };
}
export async function send(who: Actor, input: Write) {
  const { id } = await record(who, input, "reply");
  const [message] = await scoped(who.tenant, (tx) =>
    tx
      .select({ id: messages.id, status: messages.status })
      .from(messages)
      .where(eq(messages.id, id)),
  );
  if (message.status === "failed")
    throw new ORPCError("SERVICE_UNAVAILABLE", { message: "Delivery failed" });
  return message;
}
