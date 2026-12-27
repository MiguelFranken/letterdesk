import { and, eq, inArray } from "drizzle-orm";

import { instagram, instagramAddress } from "@/lib/channels/instagram";
import { inboxProfiles } from "@/lib/channels/instagram-profiles";
import { readChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { environment } from "@/lib/mcp/credentials";
import { readVersion } from "@/lib/realtime/version";
import { drafts, mcpConnectors } from "@letterdesk/database/schema";

import { catalog } from "../decisions/store";
import { draftProgress } from "../drafts/progress";
import { displayAddress } from "./mail";
import { previews } from "./pages";
import type { ListInput } from "./pages";

// Capture the revision and the visible rows in the same repeatable read.
export async function inboxSnapshot(
  who: { tenant: string; team: string },
  input: ListInput = { page: 0, filters: {}, query: "" },
) {
  const [
    page,
    revision,
    channel,
    direct,
    servers,
    suggestions,
    decisions,
    progress,
  ] = await scoped(
    who.tenant,
    async (database) => {
      const page = await previews(database, input);
      const threads = page.rows.map((row) => row.thread);

      return [
        page,
        await readVersion(database, who),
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
          .where(
            and(eq(drafts.teamId, who.team), inArray(drafts.thread, threads)),
          ),
        await catalog(database, threads),
        await draftProgress(database, who.team, threads),
      ] as const;
    },
    "snapshot",
  );

  const { rows, openCount, closedCount, nextPage } = page;
  const { names, pictures } = await inboxProfiles(
    who.tenant,
    direct?.enabled ? direct.config : undefined,
    rows,
  );

  return {
    names,
    servers,
    channelNames: {
      resend: channel?.displayName,
      instagram: direct?.displayName,
    },
    signature: channel?.enabled ? channel.signature : null,
    mailbox: channel?.enabled ? channel.config.address : undefined,
    instagram: direct?.enabled
      ? instagramAddress(direct.config.accountId)
      : undefined,
    suggestions,
    progress,
    decisions,
    revision,
    realtime: Boolean(process.env.REDIS_URL),
    openCount,
    closedCount,
    nextPage,
    settledIds: [...new Set(rows.filter((m) => m.closed).map((m) => m.thread))],
    messages: rows.map((m) => ({
      id: m.id,
      total: m.total,
      decisionPending: m.decisionPending,
      digest: m.digest,
      historyVersion: m.historyVersion,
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
      created_at: new Date(m.created_at).toISOString(),
    })),
    connected: !!channel?.enabled || !!direct?.enabled,
    bridge: !!channel?.enabled && channel.config.mode === "bridge",
    webhook: !!channel?.enabled && channel.config.mode === "webhook",
  };
}
