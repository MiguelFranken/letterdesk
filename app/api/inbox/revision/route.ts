import { authenticated } from "@/lib/session";
import { inboxRevision } from "@/lib/revision";
import { db } from "@/lib/db";
import { eq } from "drizzle-orm";
import { messages, settlements } from "@/db/schema";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await authenticated()))
    return new Response(null, { status: 401, headers });
  const rows = await db()
    .select({
      id: messages.id,
      settlement: settlements.receivedDigest,
      status: messages.status,
    })
    .from(messages)
    .leftJoin(settlements, eq(messages.thread, settlements.thread));
  return new Response(inboxRevision(rows), { headers });
}
