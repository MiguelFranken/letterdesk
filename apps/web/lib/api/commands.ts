import { createHash } from "node:crypto";

import { ORPCError } from "@orpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { start } from "workflow/api";
import { z } from "zod";

import { configured } from "@/lib/agent/memory";
import { instagram, instagramAddress } from "@/lib/channels/instagram";
import { readChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import type { Transaction } from "@/lib/db";
import { lockThread, unanswered, addReplyDraft } from "@/lib/drafts/store";
import { subjectLine } from "@/lib/inbox/mail";
import { replyInput } from "@/lib/inbox/validation";
import { deliver } from "@/lib/process";
import { seal } from "@/lib/workspace/vault";
import {
  drafts,
  messages,
  learningContexts,
  apiReceipts,
} from "@letterdesk/database/schema";

import { clearAssessment } from "../inbox/settlement";
import type { Actor } from "./access";

async function insertReply(
  tx: Transaction,
  tenant: string,
  thread: string,
  id: string,
  text: string,
  source?: string,
) {
  const input = replyInput.parse({ thread, text, id });

  const [m] = await tx
    .select({
      source: messages.id,
      recipient: messages.recipient,
      received: messages.created_at,
      sender: messages.sender,
      subject: messages.subject,
    })
    .from(messages)
    .where(
      and(eq(messages.thread, input.thread), eq(messages.status, "received")),
    )
    .orderBy(desc(messages.created_at), desc(messages.id))
    .limit(1);

  if (!m) {
    throw new ORPCError("NOT_FOUND", { message: "Unknown thread" });
  }

  if (source && m.source !== source) {
    throw new ORPCError("CONFLICT");
  }

  const direct = m.recipient.startsWith("instagram:");
  const channel = direct
    ? await instagram.readChannel(tenant, tx)
    : await readChannel(tenant, tx);

  if (!channel?.enabled) {
    throw Error("Channel unavailable");
  }

  const address =
    "accountId" in channel.config
      ? instagramAddress(channel.config.accountId)
      : channel.config.address;

  if (address !== m.recipient) {
    throw new ORPCError("NOT_FOUND", { message: "Unknown thread" });
  }

  if (direct && Date.now() - m.received.getTime() >= 86_400_000) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Instagram reply window closed",
    });
  }

  const queued = await tx
    .insert(messages)
    .values({
      tenantId: tenant,
      id: input.id,
      thread: input.thread,
      sender: address,
      recipient: m.sender,
      subject: direct ? m.subject : subjectLine(m.subject),
      body: input.text,
      signature: direct ? null : channel.signature?.trim() || null,
      status: "pending",
    })
    .onConflictDoNothing()
    .returning({ id: messages.id });

  if (queued.length) {
    await clearAssessment(tx, thread);
    await tx.delete(drafts).where(eq(drafts.thread, thread));
  }

  return queued.length ? channel.version : undefined;
}

async function dispatch(tenant: string, version: string, id: string) {
  try {
    await start(deliver, [tenant, version, id]);
  } catch {
    await scoped(tenant, async (tx) => {
      await tx
        .delete(learningContexts)
        .where(eq(learningContexts.messageId, id));

      await tx
        .update(messages)
        .set({ status: "failed" })
        .where(and(eq(messages.id, id), eq(messages.status, "pending")));
    });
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
  const context =
    learning && configured()
      ? seal(tenant, "learn:" + id, learning)
      : undefined;

  const version = await scoped(tenant, async (tx) => {
    await lockThread(tx, tenant, z.uuid().parse(thread));
    let text: string;
    if (typeof content === "string") {
      text = content;
    } else {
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

      if (!saved || !(await unanswered(tx, thread, saved.source))) {
        throw Error("Draft changed");
      }

      text = saved.body;
    }

    const channelVersion = await insertReply(
      tx,
      tenant,
      thread,
      id,
      text,
      source,
    );

    if (channelVersion && context) {
      await tx
        .insert(learningContexts)
        .values({ tenantId: tenant, messageId: id, context });
    }

    return channelVersion;
  });

  if (version) {
    await dispatch(tenant, version, id);
  }
}

export { settle } from "../inbox/settlement";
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

  let deliveryVersion: string | undefined;
  const result = await scoped(tenant, async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${actor + requestId},2))`,
    );

    const { rows } = await tx.execute<{ erased: boolean }>(
      sql`select public.erasure_fenced(${tenant}, ${thread}) as erased`,
    );

    if (rows[0].erased) {
      throw new ORPCError("NOT_FOUND");
    }

    const [old] = await tx
      .select()
      .from(apiReceipts)
      .where(
        and(eq(apiReceipts.actor, actor), eq(apiReceipts.requestId, requestId)),
      );

    if (old) {
      if (old.fingerprint !== fingerprint) {
        throw new ORPCError("CONFLICT");
      }

      return { ...old.result, fresh: false };
    }

    let saved: { id: string; version?: string };
    if (kind === "reply") {
      await lockThread(tx, tenant, thread);
      if (!(await unanswered(tx, thread, sourceId))) {
        throw new ORPCError("CONFLICT");
      }

      const id = crypto.randomUUID();
      deliveryVersion = await insertReply(
        tx,
        tenant,
        thread,
        id,
        text,
        sourceId,
      );

      if (!deliveryVersion) {
        throw new ORPCError("CONFLICT");
      }

      saved = { id };
    } else {
      const draft = await addReplyDraft(
        tx,
        tenant,
        team,
        thread,
        sourceId,
        text,
      );

      if (!draft) {
        throw new ORPCError("CONFLICT");
      }

      saved = draft;
    }

    await tx.insert(apiReceipts).values({
      tenantId: tenant,
      actor,
      requestId,
      fingerprint,
      result: { ...saved, thread },
    });

    return { ...saved, fresh: true };
  });

  if (deliveryVersion && result.fresh) {
    await dispatch(tenant, deliveryVersion, result.id);
  }

  return result;
}

export async function suggest(who: Actor, input: Write) {
  const { id, version } = await record(who, input, "draft");

  if (version === undefined) {
    throw Error("Missing draft version");
  }

  return { id, version };
}

export async function send(who: Actor, input: Write) {
  const { id } = await record(who, input, "reply");
  const [message] = await scoped(who.tenant, (tx) =>
    tx
      .select({ id: messages.id, status: messages.status })
      .from(messages)
      .where(eq(messages.id, id)),
  );

  if (!message) {
    throw new ORPCError("NOT_FOUND");
  }

  if (message.status === "failed") {
    throw new ORPCError("SERVICE_UNAVAILABLE", { message: "Delivery failed" });
  }

  return message;
}
