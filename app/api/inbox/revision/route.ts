import { authenticated } from "@/lib/session";
import { inboxRevision } from "@/lib/revision";
import { db } from "@/lib/db";
import { eq } from "drizzle-orm";
import { messages, notes, settlements } from "@/db/schema";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await authenticated()))
    return new Response(null, { status: 401, headers });
  const database = db();
  const [rows, privateNotes] = await Promise.all([
    database
      .select({
        id: messages.id,
        settlement: settlements.receivedDigest,
        status: messages.status,
      })
      .from(messages)
      .leftJoin(settlements, eq(messages.thread, settlements.thread)),
    database.select({ id: notes.id }).from(notes),
  ]);
  return new Response(inboxRevision(rows, privateNotes), { headers });
}
