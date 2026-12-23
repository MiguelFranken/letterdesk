import { start } from "workflow/api";
import { z } from "zod";

import { saveIncoming } from "../inbox/events";
import { processInbox } from "../process";
import {
  claimRecovery,
  conversationMessages,
  diagnosticFailure,
  finishRecovery,
  instagram,
  recentConversations,
} from "./instagram";
import { normalizeMessages } from "./instagram-events";

const participant = z.object({ id: z.string() });
const graphMessage = z.object({
  id: z.string().min(1),
  created_time: z.string(),
  from: participant,
  to: z.object({ data: z.array(participant).length(1) }),
  message: z.string().min(1),
});

function incoming(accountId: string, since: number, rows: Array<unknown>) {
  const messaging = [];
  for (const row of rows) {
    const item = graphMessage.safeParse(row).data;
    if (!item) {
      continue;
    }

    const timestamp = Date.parse(item.created_time);
    if (
      !Number.isFinite(timestamp) ||
      timestamp < since ||
      timestamp > Date.now()
    ) {
      continue;
    }

    messaging.push({
      sender: item.from,
      recipient: item.to.data[0],
      timestamp,
      message: { mid: item.id, text: item.message },
    });
  }

  return normalizeMessages({
    object: "instagram",
    entry: [{ id: accountId, messaging }],
  });
}

export async function recoverInstagram(
  tenant: string,
  change?: { version: string; enabled: boolean },
) {
  const claim = await claimRecovery(tenant, change);
  if (!claim) {
    return "idle";
  }

  const { config, since, version } = claim;
  try {
    const threads = await recentConversations(config, since);
    if (!threads.length) {
      await finishRecovery(tenant, version, claim.checked);

      return "quiet";
    }

    const batches = await Promise.all(
      threads.map((thread) => conversationMessages(config, thread.id)),
    );

    const messages = incoming(config.accountId, since, batches.flat());
    if (!messages.length) {
      await finishRecovery(tenant, version, claim.checked);

      return "noText";
    }

    const current = await instagram.active(tenant, version);
    if (!current.config.recovery) {
      return "idle";
    }

    for (const message of messages) {
      const work = await saveIncoming(tenant, message);
      if (work && (work.assessment || work.drafts.length)) {
        await start(processInbox, [tenant, work]);
      }
    }

    await finishRecovery(tenant, version, claim.checked);

    return "received";
  } catch (error) {
    const status = diagnosticFailure(error);
    console.warn("Instagram recovery failed", { status });

    return status;
  }
}
