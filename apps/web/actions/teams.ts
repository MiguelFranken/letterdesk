"use server";

import { asOwner } from "@/lib/workspace/audit";
import { requireIdentity } from "@/lib/workspace/session";
import { sendMail } from "@/lib/workspace/system-mail";
import { manage } from "@/lib/workspace/teams";
import type { Command } from "@/lib/workspace/teams";

export async function changeTeam(data: Command) {
  const who = await requireIdentity();

  return asOwner(who, async () => {
    const code = await manage(who.tenant, who.userId, data);
    if (code) {
      try {
        await sendMail(code.email, {
          kind: "invite",
          team: code.team,
          code: code.code,
        });
      } catch {
        await manage(who.tenant, who.userId, { kind: "revoke", id: code.id });
        throw Error("Invitation delivery failed");
      }
    }

    return Boolean(code);
  });
}
