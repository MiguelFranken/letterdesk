import { catalog } from "../decisions/store";
import { environment } from "@/lib/mcp/credentials";
import { readChannel } from "@/lib/channels/resend";
import { inboxRevision, settledThreads } from "@/lib/revision";
import { os } from "@orpc/server";
import type { Actor } from "./access";
import { scoped } from "@/lib/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  drafts,
  mcpConnectors,
  messages,
  notes,
  settlements,
} from "@/db/schema";

// This snapshot contains private notes and team suggestions. Mount only on session RPC.
export const inbox = os
  .$context<{ who: Actor }>()
  .handler(async ({ context: { who } }) => {
    const [rows, privateNotes, channel, servers, suggestions, decisions] =
      await scoped(who.tenant, async (database) => {
        const rows = await database
          .select({
            id: messages.id,
            thread: messages.thread,
            subject: messages.subject,
            sender: messages.sender,
            recipient: messages.recipient,
            body: messages.body,
            settlement: settlements.receivedDigest,
            autoSettlement: messages.autoSettlement,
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
          await catalog(database, who.team),
        ] as const;
      });

    return {
      servers,
      mailbox: channel?.config.address,
      suggestions,
      decisions,
      revision: inboxRevision(rows, privateNotes, suggestions, decisions),
      notes: privateNotes.map((n) => ({
        id: n.id,
        thread: n.thread,
        body: n.body,
        author: n.author,
        created_at: n.created_at.toISOString(),
      })),
      settledIds: settledThreads(rows),
      messages: rows.map((m) => ({
        id: m.id,
        thread: m.thread,
        sender: m.sender,
        recipient: m.recipient,
        subject: m.subject,
        body: m.body,
        status: m.status,
        autoSettlement: m.autoSettlement,
        created_at: m.created_at.toISOString(),
      })),
      connected: !!channel?.enabled,
      bridge: !!channel?.enabled && channel.config.mode === "bridge",
      webhook: !!channel?.enabled && channel.config.mode === "webhook",
    };
  });
export const privateRouter = { inbox };
