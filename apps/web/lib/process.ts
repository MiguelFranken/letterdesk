import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { messages } from "@letterdesk/database/schema";
import { renderReply } from "@letterdesk/emails";

import { learn } from "./agent/memory";
import { active, resendAdapter } from "./channels/resend";
import { checkConversation } from "./check-conversation";
import { scoped } from "./db";
import { generateDraft } from "./drafts/runner";
import { saveIncoming, pendingWork } from "./inbox/events";
import type { InboxWork } from "./inbox/events";
import { address, parentId, replyHeaders } from "./inbox/mail";
import { inbound } from "./inbox/validation";
import { unseal } from "./workspace/vault";

export async function receive(tenant: string, version: string, id: string) {
  "use workflow";

  const work = await importEmail(tenant, version, id);
  if (work) {
    await processInbox(tenant, work);
  }
}

export async function processInbox(tenant: string, work: InboxWork) {
  "use workflow";

  const { assessment, drafts } = work;
  await Promise.all([
    assessment &&
      checkConversation(tenant, assessment.thread, assessment.source),
    ...drafts.map((draft) => runDraft(tenant, draft.id)),
  ]);
}

export async function runDraft(tenant: string, id: string) {
  "use step";

  await generateDraft(tenant, id);
}

async function importEmail(tenant: string, version: string, id: string) {
  "use step";

  const { config } = await active(tenant, version);
  const existing = await scoped(tenant, (tx) => pendingWork(tx, id));
  if (existing) {
    return existing;
  }

  const { data: m, error } = await resendAdapter
    .client(config)
    .emails.receiving.get(id);

  if (error) {
    throw Error(error.name);
  }

  const inbox = config.address;
  if (
    !(m.received_for?.length ? m.received_for : m.to).some(
      (v) => v.trim().toLowerCase() === inbox,
    )
  ) {
    return;
  }

  const sender = address(m.reply_to?.[0] || m.from);
  const parent = parentId(m.headers);
  const body =
    m.text?.trim() ||
    m.html
      ?.replaceAll(/<[^>]*>/g, " ")
      .replaceAll(/\s+/g, " ")
      .trim() ||
    "(No text content)";

  return saveIncoming(
    tenant,
    inbound.parse({
      id,
      messageId: m.message_id,
      sender,
      recipient: inbox,
      subject: m.subject,
      text: body,
      parent,
      createdAt: new Date(m.created_at).toISOString(),
    }),
  );
}

export async function deliver(
  tenant: string,
  version: string,
  id: string,
  context?: string,
) {
  "use workflow";

  try {
    await sendReply(tenant, version, id);
  } catch {
    await fail(tenant, id);

    return;
  }

  await Promise.all([
    updateHeaders(tenant, version, id),
    context ? learnReply(tenant, id, context) : undefined,
  ]);
}

async function learnReply(tenant: string, id: string, context: string) {
  "use step";

  try {
    const { team, draft } = z
      .object({
        team: z.string(),
        draft: z.string().optional(),
      })
      .parse(unseal(tenant, "learn:" + id, context));

    const [mail] = await scoped(tenant, (tx) =>
      tx
        .select({ body: messages.body })
        .from(messages)
        .where(and(eq(messages.id, id), eq(messages.status, "sent"))),
    );

    if (mail) {
      await learn(tenant, team, id, mail.body, draft);
    }
  } catch {
    console.warn("Skipped reply learning");
  }
}

async function fail(tenant: string, id: string) {
  "use step";

  await scoped(tenant, (tx) =>
    tx
      .update(messages)
      .set({ status: "failed" })
      .where(and(eq(messages.id, id), eq(messages.status, "pending"))),
  );
}

async function sendReply(tenant: string, version: string, id: string) {
  "use step";

  const { config } = await active(tenant, version);
  // A lateral join keeps the exact parent timestamp and reply in one snapshot.
  const {
    rows: [m],
  } = await scoped(tenant, (tx) =>
    tx.execute<{
      sender: string;
      recipient: string;
      subject: string;
      body: string;
      status: string;
      fresh: boolean;
      parent: string | null;
      internetId: string | null;
    }>(sql`
      select reply.sender, reply.recipient, reply.subject, reply.body, reply.status,
             reply.created_at > now() - interval '23 hours' as fresh,
             parent.id as parent, parent.internet_id as "internetId"
      from ${messages} reply
      left join lateral (
        select id, internet_id
        from ${messages}
        where thread = reply.thread and status = 'received'
          and sender = reply.recipient and recipient = reply.sender
          and created_at <= reply.created_at
        order by created_at desc, id desc
        limit 1
      ) parent on true
      where reply.id = ${id}
    `),
  );

  if (m?.status === "sent") {
    return;
  }

  if (!m?.fresh || m.status !== "pending") {
    throw Error("Expired reply");
  }

  if (!m.parent) {
    throw Error("Missing parent");
  }

  if (m.sender !== config.address) {
    throw Error("Mailbox changed");
  }

  const { data, error } = await resendAdapter.client(config).emails.send(
    {
      from: m.sender,
      to: m.recipient,
      text: m.body,
      html: await renderReply(m.body),
      subject: m.subject,
      headers: replyHeaders(m.internetId),
    },
    { idempotencyKey: id },
  );

  if (error) {
    throw Error(error.name);
  }

  await scoped(tenant, (tx) =>
    tx
      .update(messages)
      .set({ status: "sent", providerId: data.id })
      .where(eq(messages.id, id)),
  );
}

async function updateHeaders(tenant: string, version: string, id: string) {
  "use step";

  // A bridge deployment uses a sending-only key without permission to read sent mail.
  const { config } = await active(tenant, version);
  if (config.mode === "bridge") {
    return;
  }

  const [m] = await scoped(tenant, (tx) =>
    tx
      .select({ providerId: messages.providerId })
      .from(messages)
      .where(eq(messages.id, id)),
  );

  if (!m?.providerId) {
    throw Error("Missing provider ID");
  }

  const { data, error } = await resendAdapter
    .client(config)
    .emails.get(m.providerId);

  if (error || !data.message_id) {
    throw Error("Message-ID unavailable");
  }

  await scoped(tenant, (tx) =>
    tx
      .update(messages)
      .set({ internetId: data.message_id })
      .where(eq(messages.id, id)),
  );
}
