"use server";

import { inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { start } from "workflow/api";

import {
  disconnect,
  instagramHandles,
  refreshSubscription,
} from "@/lib/channels/instagram";
import {
  beginLogin,
  callbackPath,
  lifetime,
  loginCookie,
  settingsPath,
} from "@/lib/channels/instagram-login";
import { recoverInstagram } from "@/lib/channels/instagram-recovery";
import { active, resendAdapter, writeChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { receive } from "@/lib/process";
import { requireIdentity } from "@/lib/workspace/session";
import { messages } from "@letterdesk/database/schema";

export async function loginInstagram() {
  const login = await beginLogin(await requireIdentity());
  const jar = await cookies();
  jar.set(loginCookie, login.cookie, {
    path: callbackPath,
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    maxAge: lifetime,
  });

  redirect(login.url);
}

export async function loadInstagramHandles() {
  const who = await requireIdentity();

  return instagramHandles(who.tenant);
}

export async function pollInstagram() {
  const who = await requireIdentity();
  await recoverInstagram(who.tenant);
}

export async function setInstagramRecovery(version: string, enabled: boolean) {
  const who = await requireIdentity();
  if (!who.owner || typeof enabled !== "boolean") {
    throw Error("Forbidden");
  }

  const result = await recoverInstagram(who.tenant, { version, enabled });
  revalidatePath("/settings", "layout");
  revalidatePath("/");
  redirect(settingsPath + "&instagram=recovery-" + result);
}

export async function refreshInstagram(version: string) {
  const who = await requireIdentity();
  if (!who.owner) {
    throw Error("Forbidden");
  }

  const status = await refreshSubscription(who.tenant, version).catch(
    () => "unverified",
  );

  redirect(settingsPath + "&instagram=" + status);
}

export async function disconnectInstagram(version: string) {
  const who = await requireIdentity();
  if (!who.owner) {
    throw Error("Forbidden");
  }

  const status = await disconnect(who.tenant, version);
  revalidatePath("/settings", "layout");
  revalidatePath("/");
  redirect(settingsPath + "&instagram=" + status);
}

export async function configure(form: FormData) {
  const who = await requireIdentity();
  if (!who.owner) {
    throw Error("Forbidden");
  }

  const version = await writeChannel(who.tenant, form);
  if (version) {
    revalidatePath("/settings", "layout");
    revalidatePath("/");
  }

  return version;
}

export async function sync() {
  const { tenant } = await requireIdentity();
  const { config, version } = await active(tenant);
  if (config.mode === "bridge") {
    throw Error("Manual import disabled");
  }

  const { data, error } = await resendAdapter
    .client(config)
    .emails.receiving.list({ limit: 20 });

  if (error) {
    throw Error("Sync failed");
  }

  const ids = data.data
    .filter((m) =>
      (m.received_for?.length ? m.received_for : m.to).some(
        (v) => v.toLowerCase() === config.address,
      ),
    )
    .map((m) => m.id)
    .reverse();

  if (!ids.length) {
    return 0;
  }

  const existing = await scoped(tenant, (tx) =>
    tx
      .select({ providerId: messages.providerId })
      .from(messages)
      .where(inArray(messages.providerId, ids)),
  );

  const imported = new Set(existing.map((message) => message.providerId));
  const fresh = ids.filter((id) => !imported.has(id));
  for (const id of fresh) {
    await start(receive, [tenant, version, id]);
  }

  return fresh.length;
}
