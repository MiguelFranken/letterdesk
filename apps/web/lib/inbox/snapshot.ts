import { and, desc, eq, inArray } from "drizzle-orm";

import { instagram, instagramAddress } from "@/lib/channels/instagram";
import { inboxProfiles } from "@/lib/channels/instagram-profiles";
import { readChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { inboxRevision, settledThreads } from "@/lib/inbox/revision";
import { environment } from "@/lib/mcp/credentials";
import {
  drafts,
  mcpConnectors,
  messages,
  notes,
  settlements,
} from "@letterdesk/database/schema";

import { catalog } from "../decisions/store";
import { displayAddress } from "./mail";

// One consistent view prevents a poll from observing half of an inbound commit.
export async function inboxSnapshot(who: { tenant: string; team: string }) {
  const [rows, privateNotes, channel, direct, servers, suggestions, decisions] =
    await scoped(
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
            autoSettlement: messages.autoSettlement,
            status: messages.status,
            created_at: messages.created_at,
          })
          .from(messages)
          .leftJoin(settlements, eq(messages.thread, settlements.thread))
          .orderBy(desc(messages.created_at), desc(messages.id));

        const privateNotes = await database
          .select({
            id: notes.id,
            thread: notes.thread,
            body: notes.body,
            author: notes.author,
            created_at: notes.created_at,
          })
          .from(notes);

        return [
          rows,
          privateNotes,
          await readChannel(who.tenant, database),
          await instagram.readChannel(who.tenant, database),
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
          await catalog(database),
        ] as const;
      },
      "snapshot",
    );

  const { names, pictures } = await inboxProfiles(
    who.tenant,
    direct?.enabled ? direct.config : undefined,
    rows,
  );

  return {
    names,
    servers,
    channelMode: channel?.config.mode,
    recoverInstagram:
      !process.env.CRON_SECRET && !!direct?.enabled && !!direct.config.recovery,
    mailbox: channel?.enabled ? channel.config.address : undefined,
    instagram: direct?.enabled
      ? instagramAddress(direct.config.accountId)
      : undefined,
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
      senderLabel: displayAddress(m.sender, names),
      recipientLabel: displayAddress(m.recipient, names),
      senderPicture: pictures[m.sender],
      subject: m.subject,
      body: m.body,
      status: m.status,
      autoSettlement: m.autoSettlement,
      created_at: m.created_at.toISOString(),
    })),
    connected: !!channel?.enabled || !!direct?.enabled,
    bridge: !!channel?.enabled && channel.config.mode === "bridge",
    webhook: !!channel?.enabled && channel.config.mode === "webhook",
  };
}
