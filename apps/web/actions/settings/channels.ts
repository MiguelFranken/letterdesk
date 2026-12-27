"use server";

import { and, eq, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { start } from "workflow/api";

import { catalog } from "@/lib/channels/catalog";
import { disconnect, refreshSubscription } from "@/lib/channels/instagram";
import {
  beginLogin,
  callbackPath,
  lifetime,
  loginCookie,
} from "@/lib/channels/instagram-login";
import { active, resendAdapter, writeChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { receive } from "@/lib/process";
import { returnCookie, returnOptions } from "@/lib/settings/return-cookie";
import { asOwner } from "@/lib/workspace/audit";
import { requireIdentity } from "@/lib/workspace/session";
import { channels, messages } from "@letterdesk/database/schema";

export async function setupChannels() {
  await requireIdentity();
  const name = await returnCookie();
  if (name) {
    (await cookies()).set(name, "channels", returnOptions);
  }

  redirect("/inbox");
}

export async function loginInstagram() {
  const who = await requireIdentity();
  const login = await asOwner(who, () => beginLogin(who));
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

export async function refreshInstagram(version: string) {
  const who = await requireIdentity();

  return asOwner(who, async () => {
    const status = await refreshSubscription(who.tenant, version).catch(
      () => "unverified",
    );

    return status;
  });
}

export async function disconnectInstagram(version: string) {
  const who = await requireIdentity();

  return asOwner(who, async () => {
    const status = await disconnect(who.tenant, version);
    revalidatePath("/inbox");

    return status;
  });
}

export async function renameChannel(
  kind: string,
  previous: string | null,
  input: string,
) {
  const who = await requireIdentity();

  return asOwner(who, async () => {
    const provider = catalog.find((item) => item.available && item.id === kind);
    if (!provider || typeof input !== "string" || input.length > 64) {
      throw Error("Invalid channel name or permissions");
    }

    const displayName = input.trim() || null;
    // Renaming must not rotate the version used by in-flight deliveries.
    const [updated] = await scoped(who.tenant, (tx) =>
      tx
        .update(channels)
        .set({ displayName })
        .where(
          and(
            eq(channels.tenantId, who.tenant),
            eq(channels.kind, provider.id),
            eq(channels.enabled, true),
            previous === null
              ? isNull(channels.displayName)
              : eq(channels.displayName, previous),
          ),
        )
        .returning({ name: channels.displayName }),
    );

    if (!updated) {
      throw Error("Channel changed");
    }

    revalidatePath("/inbox");

    return updated.name;
  });
}

export async function saveResendSignature(
  previous: string | null,
  input: string,
) {
  const who = await requireIdentity();

  return asOwner(who, async () => {
    if (typeof input !== "string" || input.length > 2000) {
      throw Error("Invalid signature or permissions");
    }

    // Keep the delivery version stable when editing the mailbox signature.
    const signature = input.trim() ? input : null;
    const [updated] = await scoped(who.tenant, (tx) =>
      tx
        .update(channels)
        .set({ signature })
        .where(
          and(
            eq(channels.tenantId, who.tenant),
            eq(channels.kind, "resend"),
            previous === null
              ? isNull(channels.signature)
              : eq(channels.signature, previous),
          ),
        )
        .returning({ signature: channels.signature }),
    );

    if (!updated) {
      throw Error("Channel changed");
    }

    revalidatePath("/inbox");

    return updated.signature;
  });
}

export async function deleteResendChannel(version: string) {
  const who = await requireIdentity();

  return asOwner(who, async () => {
    const [deleted] = await scoped(who.tenant, (tx) =>
      tx
        .delete(channels)
        .where(
          and(
            eq(channels.tenantId, who.tenant),
            eq(channels.kind, "resend"),
            eq(channels.version, version),
          ),
        )
        .returning({ version: channels.version }),
    );

    revalidatePath("/inbox");

    return Boolean(deleted);
  });
}

export async function configure(form: FormData) {
  const who = await requireIdentity();

  return asOwner(who, async () => {
    const version = await writeChannel(who.tenant, form);
    if (version) {
      revalidatePath("/inbox");
    }

    return version;
  });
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
