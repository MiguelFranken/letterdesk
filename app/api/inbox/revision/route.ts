import { identity } from "@/lib/session";
import { inboxRevision } from "@/lib/revision";
import { scoped } from "@/lib/db";
import { eq } from "drizzle-orm";
import { messages, notes, settlements } from "@/db/schema";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  const who = await identity();
  if (!who) return new Response(null, { status: 401, headers });

  const [rows, privateNotes] = await scoped(who.tenant, async (database) => {
    const rows = await database
      .select({
        id: messages.id,
        settlement: settlements.receivedDigest,
        status: messages.status,
      })
      .from(messages)
      .leftJoin(settlements, eq(messages.thread, settlements.thread));
    const privateNotes = await database.select({ id: notes.id }).from(notes);
    return [rows, privateNotes] as const;
  });
  return new Response(inboxRevision(rows, privateNotes), { headers });
}
