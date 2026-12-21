import { environment } from "@/lib/mcp/credentials";
import { readChannel } from "@/lib/channels/resend";
import { inboxRevision, settledThreads } from "@/lib/revision";
import { identity, currentSession } from "@/lib/session";
import { scoped } from "@/lib/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  drafts,
  mcpConnectors,
  messages,
  notes,
  settlements,
} from "@/db/schema";
import { Desk, Gate } from "./ui";
export const dynamic = "force-dynamic";
export default async function Page() {
  const who = await identity();
  if (!who) {
    const user = (await currentSession())?.user;
    return (
      <Gate
        person={user ? { name: user.name, email: user.email } : undefined}
      />
    );
  }

  const [rows, privateNotes, channel, servers, suggestions] = await scoped(
    who.tenant,
    async (database) => {
      const rows = await database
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
        .orderBy(desc(messages.created_at));
      const privateNotes = await database.select().from(notes);
      return [
        rows,
        privateNotes,
        await readChannel(who.tenant, database),
        await database
          .select({
            id: mcpConnectors.id,
            name: mcpConnectors.name,
            status: mcpConnectors.status,
          })
          .from(mcpConnectors)
          .where(
            and(
              eq(mcpConnectors.environment, environment()),
              eq(mcpConnectors.provider, "connect"),
              inArray(mcpConnectors.status, [
                "connected",
                "reauthorization-required",
              ]),
            ),
          ),
        await database
          .select({
            id: drafts.id,
            source: drafts.source,
            thread: drafts.thread,
            body: drafts.body,
            editedBy: drafts.editedBy,
            version: drafts.version,
          })
          .from(drafts)
          .where(eq(drafts.teamId, who.team)),
      ] as const;
    },
  );

  return (
    <Desk
      servers={servers}
      key={who.tenant + who.team}
      account={{ name: who.name, email: who.email }}
      mailbox={channel?.config.address}
      suggestions={suggestions}
      revision={inboxRevision(rows, privateNotes, suggestions)}
      notes={privateNotes.map((n) => ({
        id: n.id,
        thread: n.thread,
        body: n.body,
        author: n.author,
        created_at: n.created_at.toISOString(),
      }))}
      settledIds={settledThreads(rows)}
      messages={rows.map((m) => ({
        id: m.id,
        thread: m.thread,
        sender: m.sender,
        recipient: m.recipient,
        subject: m.subject,
        body: m.body,
        status: m.status,
        created_at: m.created_at.toISOString(),
      }))}
      connected={!!channel?.enabled}
      bridge={channel?.enabled && channel.config.mode === "bridge"}
      webhook={!!channel?.enabled && channel.config.mode === "webhook"}
    />
  );
}
