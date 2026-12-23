"use server";

import { inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";

import { instagram } from "@/lib/channels/instagram";
import { active, resendAdapter, writeChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { receive } from "@/lib/process";
import { requireIdentity } from "@/lib/workspace/session";
import { messages } from "@letterdesk/database/schema";

export async function configure(form: FormData) {
  return saveSettings(form, writeChannel);
}

export async function configureInstagram(form: FormData) {
  return saveSettings(form, instagram.writeChannel);
}

async function saveSettings(form: FormData, write: typeof writeChannel) {
  const who = await requireIdentity();
  if (!who.owner) {
    throw Error("Forbidden");
  }

  const version = await write(who.tenant, form);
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
