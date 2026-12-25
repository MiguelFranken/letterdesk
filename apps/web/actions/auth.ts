"use server";

import { redirect } from "next/navigation";

import { auth, currentSession } from "@/lib/workspace/session";
import { enter } from "@/lib/workspace/teams";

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
