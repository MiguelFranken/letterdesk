import { learn } from "./team-memory";
import { unseal } from "./vault";
import { generateDraft } from "./draft-runner";
import { renderReply } from "@letterdesk/emails";
import { and, desc, eq, gt, lte, sql } from "drizzle-orm";
import { messages } from "@/db/schema";
import { inbound } from "./validation";
import { saveIncoming, pendingWork, type InboxWork } from "./inbound";
import { checkConversation } from "./check-conversation";
import { scoped } from "./db";
import { active, resendAdapter } from "./channels/resend";
import { address, parentId, replyHeaders } from "./mail";

export async function receive(tenant: string, version: string, id: string) {
  "use workflow";
  const work = await importEmail(tenant, version, id);
  if (work) await processInbox(tenant, work);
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
  if (existing) return existing;

  const { data: m, error } = await resendAdapter
    .client(config)
    .emails.receiving.get(id);
  if (error) throw Error(error.name);
  const inbox = config.address;
  if (
    !(m.received_for?.length ? m.received_for : m.to).some(
      (v) => v.trim().toLowerCase() === inbox,
    )
  )
    return;
  const sender = address(m.reply_to?.[0] || m.from);
  const parent = parentId(m.headers);
  const body =
    m.text?.trim() ||
    m.html
      ?.replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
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
    const { team, draft } = unseal(tenant, "learn:" + id, context) as {
      team: string;
      draft?: string;
    };
    const [mail] = await scoped(tenant, (tx) =>
      tx
        .select({ body: messages.body })
        .from(messages)
        .where(and(eq(messages.id, id), eq(messages.status, "sent"))),
    );
    if (mail) await learn(tenant, team, id, mail.body, draft);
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
  const [m] = await scoped(tenant, (tx) =>
    tx
      .select()
      .from(messages)
      .where(
        and(
          eq(messages.id, id),
          eq(messages.status, "pending"),
          gt(messages.created_at, sql`now()-interval '23 hours'`),
        ),
      )
      .limit(1),
  );
  if (!m) {
    if (
      (
        await scoped(tenant, (tx) =>
          tx
            .select({ id: messages.id })
            .from(messages)
            .where(and(eq(messages.id, id), eq(messages.status, "sent"))),
        )
      ).length
    )
      return;
    throw Error("Expired reply");
  }
  const [parent] = await scoped(tenant, (tx) =>
    tx
      .select({ internetId: messages.internetId })
      .from(messages)
      .where(
        and(
          eq(messages.thread, m.thread),
          eq(messages.status, "received"),
          eq(messages.sender, m.recipient),
          eq(messages.recipient, m.sender),
          // Compare in Postgres to preserve sub-millisecond precision.
          lte(
            messages.created_at,
            tx
              .select({ at: messages.created_at })
              .from(messages)
              .where(eq(messages.id, id)),
          ),
        ),
      )
      .orderBy(desc(messages.created_at))
      .limit(1),
  );
  if (!parent) throw Error("Missing parent");
  if (m.sender !== config.address) throw Error("Mailbox changed");
  const { data, error } = await resendAdapter.client(config).emails.send(
    {
      from: m.sender,
      to: m.recipient,
      text: m.body,
      html: await renderReply(m.body),
      subject: m.subject,
      headers: replyHeaders(parent.internetId),
    },
    { idempotencyKey: id },
  );
  if (error) throw Error(error.name);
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
  if (config.mode === "bridge") return;
  const [m] = await scoped(tenant, (tx) =>
    tx
      .select({ providerId: messages.providerId })
      .from(messages)
      .where(eq(messages.id, id)),
  );
  if (!m?.providerId) throw Error("Missing provider ID");
  const { data, error } = await resendAdapter
    .client(config)
    .emails.get(m.providerId);
  if (error || !data.message_id) throw Error("Message-ID unavailable");
  await scoped(tenant, (tx) =>
    tx
      .update(messages)
      .set({ internetId: data.message_id })
      .where(eq(messages.id, id)),
  );
}
