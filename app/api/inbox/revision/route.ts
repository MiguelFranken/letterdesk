import { authenticated } from "@/lib/session";
import { inboxRevision } from "@/lib/revision";
import { db } from "@/lib/db";
import { messages } from "@/db/schema";

export async function GET() {
  const headers = { "Cache-Control": "private, no-store" };
  if (!(await authenticated()))
    return new Response(null, { status: 401, headers });
  const rows = await db()
    .select({ id: messages.id, status: messages.status })
    .from(messages);
  return new Response(inboxRevision(rows), { headers });
}
