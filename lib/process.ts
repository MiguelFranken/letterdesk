import { and, desc, eq, gt, lte, sql } from "drizzle-orm";
import { messages } from "@/db/schema";
import { inbound } from "./validation";
import { saveIncoming } from "./inbound";
import { db, mail } from "./db";
import { address, parentId, replyHeaders } from "./mail";

export async function receive(id: string) {
  "use workflow";
  await importEmail(id);
}

async function importEmail(id: string) {
  "use step";
  if (
    (
      await db()
        .select({ id: messages.id })
        .from(messages)
        .where(eq(messages.providerId, id))
    ).length
  )
    return;
  const { data: m, error } = await mail().emails.receiving.get(id);
  if (error) throw Error(error.name);
  const inbox = address(process.env.INBOX_ADDRESS!);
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
  await saveIncoming(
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
export async function deliver(id: string) {
  "use workflow";
  try {
    await sendReply(id);
  } catch {
    await fail(id);
    return;
  }
  await updateHeaders(id);
}
async function fail(id: string) {
  "use step";
  await db()
    .update(messages)
    .set({ status: "failed" })
    .where(and(eq(messages.id, id), eq(messages.status, "pending")));
}
async function sendReply(id: string) {
  "use step";
  const database = db();
  const [m] = await database
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.id, id),
        eq(messages.status, "pending"),
        gt(messages.created_at, sql`now()-interval '23 hours'`),
      ),
    )
    .limit(1);
  if (!m) {
    if (
      (
        await database
          .select({ id: messages.id })
          .from(messages)
          .where(and(eq(messages.id, id), eq(messages.status, "sent")))
      ).length
    )
      return;
    throw Error("Expired reply");
  }
  const [parent] = await database
    .select({ internetId: messages.internetId })
    .from(messages)
    .where(
      and(
        eq(messages.thread, m.thread),
        eq(messages.status, "received"),
        eq(messages.sender, m.recipient),
        eq(messages.recipient, m.sender),
        lte(messages.created_at, m.created_at),
      ),
    )
    .orderBy(desc(messages.created_at))
    .limit(1);
  if (!parent) throw Error("Missing parent");
  if (m.sender !== address(process.env.INBOX_ADDRESS!))
    throw Error("Mailbox changed");
  const { data, error } = await mail().emails.send(
    {
      from: m.sender,
      to: m.recipient,
      text: m.body,
      subject: m.subject,
      headers: replyHeaders(parent.internetId),
    },
    { idempotencyKey: id },
  );
  if (error) throw Error(error.name);
  await database
    .update(messages)
    .set({ status: "sent", providerId: data.id })
    .where(eq(messages.id, id));
}
async function updateHeaders(id: string) {
  "use step";
  // A bridge deployment uses a sending-only key without permission to read sent mail.
  if (process.env.LETTERDESK_BRIDGE_SECRET) return;
  const database = db();
  const [m] = await database
    .select({ providerId: messages.providerId })
    .from(messages)
    .where(eq(messages.id, id));
  if (!m?.providerId) throw Error("Missing provider ID");
  const { data, error } = await mail().emails.get(m.providerId);
  if (error || !data.message_id) throw Error("Message-ID unavailable");
  await database
    .update(messages)
    .set({ internetId: data.message_id })
    .where(eq(messages.id, id));
}
