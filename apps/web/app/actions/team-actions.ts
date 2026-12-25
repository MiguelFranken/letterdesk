"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth, currentSession, requireIdentity } from "@/lib/workspace/session";
import { sendMail } from "@/lib/workspace/system-mail";
import { enter, manage } from "@/lib/workspace/teams";
import type { Command } from "@/lib/workspace/teams";

export async function onboard(input: unknown) {
  const session = await currentSession();
  if (!session) {
    redirect("/login");
  }

  if (!session.user.emailVerified) {
    return false;
  }

  try {
    await enter(session.user.id, session.user.email, input);

    return true;
  } catch {
    return false;
  }
}

export async function changeTeam(data: Command) {
  const who = await requireIdentity();
  if (!who.owner) {
    throw Error("Forbidden");
  }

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

  revalidatePath("/settings", "layout");

  return Boolean(code);
}

export async function confirmAddress(token: string) {
  if (typeof token !== "string" || !token || token.length > 4096) {
    return false;
  }

  try {
    const result = await auth().api.verifyEmail({ query: { token } });

    return result?.status === true;
  } catch {
    return false;
  }
}
