import { inboxRevision } from "@/lib/revision";
import { authenticated } from "@/lib/session";
import { db } from "@/lib/db";
import { messages } from "@/db/schema";
import { desc } from "drizzle-orm";
import { Desk, Gate } from "./ui";
export const dynamic = "force-dynamic";
export default async function Page() {
  if (!(await authenticated())) return <Gate />;
  const rows = await db()
    .select({
      id: messages.id,
      thread: messages.thread,
      subject: messages.subject,
      sender: messages.sender,
      recipient: messages.recipient,
      body: messages.body,
      status: messages.status,
      created_at: messages.created_at,
    })
    .from(messages)
    .orderBy(desc(messages.created_at));
  return (
    <Desk
      revision={inboxRevision(rows)}
      messages={rows.map((m) => ({
        ...m,
        created_at: m.created_at.toISOString(),
      }))}
      connected={!!(process.env.INBOX_ADDRESS && process.env.RESEND_API_KEY)}
      bridge={!!process.env.LETTERDESK_BRIDGE_SECRET}
      webhook={!!process.env.RESEND_WEBHOOK_SECRET}
    />
  );
}
