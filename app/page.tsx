import { inboxRevision, settledThreads } from "@/lib/revision";
import { authenticated } from "@/lib/session";
import { db } from "@/lib/db";
import { desc, eq } from "drizzle-orm";
import { messages, notes, settlements } from "@/db/schema";
import { Desk, Gate } from "./ui";
export const dynamic = "force-dynamic";
export default async function Page() {
  if (!(await authenticated())) return <Gate />;
  const database = db();
  const [rows, privateNotes] = await Promise.all([
    database
      .select({
        id: messages.id,
        thread: messages.thread,
        subject: messages.subject,
        sender: messages.sender,
        recipient: messages.recipient,
        body: messages.body,
        settlement: settlements.receivedDigest,
        status: messages.status,
        created_at: messages.created_at,
      })
      .from(messages)
      .leftJoin(settlements, eq(messages.thread, settlements.thread))
      .orderBy(desc(messages.created_at)),
    database.select().from(notes),
  ]);
  return (
    <Desk
      revision={inboxRevision(rows, privateNotes)}
      notes={privateNotes.map((n) => ({
        ...n,
        created_at: n.created_at.toISOString(),
      }))}
      settledIds={settledThreads(rows)}
      messages={rows.map(({ settlement: _, ...m }) => ({
        ...m,
        created_at: m.created_at.toISOString(),
      }))}
      connected={!!(process.env.INBOX_ADDRESS && process.env.RESEND_API_KEY)}
      bridge={!!process.env.LETTERDESK_BRIDGE_SECRET}
      webhook={!!process.env.RESEND_WEBHOOK_SECRET}
    />
  );
}
