import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";

import {
  channels,
  instagramRoutes,
  messages,
} from "@letterdesk/database/schema";

import { db, scoped } from "../db";
import { seal } from "../workspace/vault";
import { channelReader } from "./store";

const account = z.string().regex(/^\d{1,32}$/);
const token = z.string().min(20).max(4096).regex(/^\S+$/);
const configSchema = z.object({
  accountId: account,
  username: z.string().min(1),
  accessToken: z.union([token, z.literal("")]),
  connectedAt: z.number().optional(),
  recovery: z.object({ since: z.number(), checked: z.number() }).optional(),
});

type Config = z.infer<typeof configSchema>;

export function instagramAddress(id: string) {
  return "instagram:" + id;
}

export const instagram = channelReader({
  kind: "instagram",
  validate: configSchema,
  summary({ accountId, username, recovery }: Config, enabled, version) {
    return { accountId, username, enabled, version, recovering: !!recovery };
  },
});

const graph = "https://graph.facebook.com/v25.0/";

class GraphError extends Error {
  constructor(readonly code?: number) {
    super("Instagram request failed");
  }
}

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestInit,
) {
  const response = await fetch(graph + path, {
    ...options,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const result = z
      .object({ error: z.object({ code: z.number() }) })
      .safeParse(body);

    const code = result.data?.error.code;
    console.warn("Instagram Graph request failed", {
      status: response.status,
      code,
    });

    throw new GraphError(code);
  }

  return schema.parse(await response.json());
}

function authorization(accessToken: string) {
  return { Authorization: "Bearer " + token.parse(accessToken) };
}

export async function exchange(code: string, redirectUri: string) {
  const result = await request(
    "oauth/access_token",
    z.object({ access_token: token }),
    {
      method: "POST",
      body: new URLSearchParams({
        client_id: account.parse(process.env.META_APP_ID),
        client_secret: z.string().min(16).parse(process.env.META_APP_SECRET),
        redirect_uri: redirectUri,
        code,
      }),
    },
  );

  const profile = z.object({ id: account, username: z.string().min(1) });
  const accounts = await request(
    "me/assigned_instagram_accounts?fields=id,username&limit=2",
    z.object({
      data: z.array(profile),
      paging: z.object({ next: z.string().optional() }).optional(),
    }),
    { headers: authorization(result.access_token) },
  );

  // Never pick an arbitrary account when a portfolio grants several.
  if (accounts.data.length !== 1 || accounts.paging?.next) {
    return null;
  }

  const [{ id, username }] = accounts.data;

  return { accountId: id, username, accessToken: result.access_token };
}

export async function destination(accountId: string) {
  return db().transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.instagram_account',${accountId},true)`,
    );

    const [route] = await tx
      .select()
      .from(instagramRoutes)
      .where(eq(instagramRoutes.accountId, accountId));

    return route?.tenantId;
  });
}

async function subscription(
  config: Config,
  enabled: boolean,
  fields = "messages,standby",
) {
  await request(
    config.accountId + "/subscribed_apps",
    z.object({ success: z.literal(true) }),
    {
      method: enabled ? "POST" : "DELETE",
      headers: authorization(config.accessToken),
      body: enabled
        ? new URLSearchParams({ subscribed_fields: fields })
        : undefined,
    },
  );
}

async function subscribe(config: Config) {
  try {
    await subscription(config, true);

    return "renewed";
  } catch (error) {
    // Some Graph configurations only expose standby on the app dashboard.
    if (!(error instanceof GraphError) || error.code !== 100) {
      throw error;
    }

    await subscription(config, true, "messages");

    return "basic";
  }
}

export function diagnosticFailure(error: unknown) {
  if (error instanceof GraphError && error.code) {
    return "graph" + error.code;
  }

  if (error instanceof Error && error.name === "ZodError") {
    return "format";
  }

  return "unavailable";
}

const subscriptionEntry = z.object({
  id: account.optional(),
  subscribed_fields: z.array(z.string()).nullish(),
});

async function checkFields(config: Config) {
  const apps = await request(
    config.accountId + "/subscribed_apps",
    z.object({ data: z.array(z.unknown()) }),
    { headers: authorization(config.accessToken) },
  );

  // A list may include other integrations. Never attribute their fields to us.
  const entries = apps.data.map(
    (item) => subscriptionEntry.safeParse(item).data,
  );

  const appId = account.parse(process.env.META_APP_ID);
  const app = entries.find((item) => item?.id === appId);
  if (!app) {
    return entries.some((item) => !item?.id) ? "unknown" : "missing";
  }

  if (!app.subscribed_fields) {
    return "unlisted";
  }

  if (!app.subscribed_fields.includes("messages")) {
    return "missing";
  }

  return app.subscribed_fields.includes("standby") ? "subscribed" : "primary";
}

async function checkInbox(config: Config) {
  const inbox = await request(
    config.accountId + "/conversations?platform=instagram&fields=id&limit=1",
    z.object({ data: z.array(z.object({ id: z.string() })) }),
    { headers: authorization(config.accessToken) },
  );

  return inbox.data.length ? "readable" : "empty";
}

export async function refreshSubscription(tenant: string, version: string) {
  return scoped(tenant, async (tx) => {
    // Serialize with disconnect so a stale form cannot revive a subscription.
    const [row] = await tx
      .select({ version: channels.version })
      .from(channels)
      .where(instagram.match(tenant))
      .for("update");

    if (!row || row.version !== version) {
      return "changed";
    }

    const current = await instagram.readChannel(tenant, tx);
    if (!current?.enabled) {
      return "changed";
    }

    const { config } = current;
    const renewal = await subscribe(config).catch(diagnosticFailure);
    const [fields, inbox] = await Promise.all([
      checkFields(config).catch(diagnosticFailure),
      checkInbox(config).catch(diagnosticFailure),
    ]);

    // Only fixed status labels and numeric Graph codes leave the server.
    return [renewal, fields, inbox].join(".");
  });
}

export async function connect(
  tenant: string,
  version: string | null,
  config: Config,
) {
  const data = configSchema.parse(config);

  return scoped(tenant, async (tx) => {
    const current = await instagram.readChannel(tenant, tx);
    if ((current?.version ?? null) !== version) {
      return false;
    }

    if (current?.enabled && current.config.accountId !== data.accountId) {
      return false;
    }

    const values = {
      enabled: true,
      version: crypto.randomUUID(),
      config: seal(tenant, "instagram", {
        ...data,
        connectedAt: Date.now(),
        recovery: current?.enabled ? current.config.recovery : undefined,
      }),
    };

    const saved = current
      ? await tx
          .update(channels)
          .set(values)
          .where(
            and(instagram.match(tenant), eq(channels.version, current.version)),
          )
          .returning({ version: channels.version })
      : await tx
          .insert(channels)
          .values({ ...values, tenantId: tenant, kind: "instagram" })
          .onConflictDoNothing()
          .returning({ version: channels.version });

    if (!saved.length) {
      return false;
    }

    // Reserve the account before subscribing. A conflict or failed subscription
    // rolls back both the credentials and the global routing key.
    if (!current?.enabled) {
      await tx
        .insert(instagramRoutes)
        .values({ tenantId: tenant, accountId: data.accountId });
    }

    await subscribe(data);

    return true;
  });
}

export async function disconnect(tenant: string, version: string) {
  return scoped(tenant, async (tx) => {
    const current = await instagram.readChannel(tenant, tx);
    if (!current?.enabled || current.version !== version) {
      return "changed";
    }

    const [saved] = await tx
      .update(channels)
      .set({
        enabled: false,
        version: crypto.randomUUID(),
        config: seal(tenant, "instagram", {
          ...current.config,
          accessToken: "",
        }),
      })
      .where(and(instagram.match(tenant), eq(channels.version, version)))
      .returning({ id: channels.tenantId });

    if (!saved) {
      return "changed";
    }

    await tx
      .delete(instagramRoutes)
      .where(eq(instagramRoutes.tenantId, tenant));

    try {
      await subscription(current.config, false);

      return "disconnected";
    } catch {
      // A revoked token must never prevent removal of local access.
      return "revoked";
    }
  });
}

type Recovery = { version: string; enabled: boolean };

// Claim one API read per account across tabs and team members. Updating only
// the encrypted settings keeps pending replies tied to the same login version.
export async function claimRecovery(tenant: string, change?: Recovery) {
  return scoped(tenant, async (tx) => {
    await tx
      .select({ version: channels.version })
      .from(channels)
      .where(instagram.match(tenant))
      .for("update");

    const current = await instagram.readChannel(tenant, tx);
    if (!current?.enabled || (change && change.version !== current.version)) {
      return;
    }

    const { config, version } = current;
    const now = Date.now();
    const previous = config.recovery;
    if (!change && (!previous || now - previous.checked < 60_000)) {
      return;
    }

    const since =
      previous?.since ?? Math.max(config.connectedAt ?? 0, now - 30 * 60_000);

    const recovery =
      change?.enabled === false ? undefined : { since, checked: now };

    await tx
      .update(channels)
      .set({ config: seal(tenant, "instagram", { ...config, recovery }) })
      .where(instagram.match(tenant));

    if (recovery) {
      return {
        config,
        version,
        checked: now,
        since: Math.max(since, now - 86_400_000),
      };
    }
  });
}

export async function finishRecovery(
  tenant: string,
  version: string,
  checked: number,
) {
  await scoped(tenant, async (tx) => {
    await tx
      .select({ version: channels.version })
      .from(channels)
      .where(instagram.match(tenant))
      .for("update");

    const current = await instagram.readChannel(tenant, tx);
    const recovery = current?.config.recovery;
    if (
      !current?.enabled ||
      current.version !== version ||
      recovery?.checked !== checked
    ) {
      return;
    }

    // Overlap one interval to allow for delayed Graph visibility.
    const since = Math.max(recovery.since, checked - 120_000);
    const config = { ...current.config, recovery: { since, checked } };
    await tx
      .update(channels)
      .set({ config: seal(tenant, "instagram", config) })
      .where(instagram.match(tenant));
  });
}

const participant = z.object({
  id: account,
  username: z.string().regex(/^[a-zA-Z0-9._]{1,30}$/),
});

export async function instagramHandles(tenant: string) {
  const channel = await instagram.readChannel(tenant);
  const names: Record<string, string> = {};
  if (!channel?.enabled) {
    return names;
  }

  const { config } = channel;
  const own = instagramAddress(config.accountId);
  names[own] = "@" + config.username;

  // Only resolve senders already present in this workspace's connected inbox.
  const senders = await scoped(tenant, (tx) =>
    tx
      .select({ sender: messages.sender })
      .from(messages)
      .where(and(eq(messages.status, "received"), eq(messages.recipient, own)))
      .groupBy(messages.sender)
      .orderBy(desc(sql`max(${messages.created_at})`)),
  );

  const missing = new Set(senders.map((row) => row.sender));
  if (!missing.size) {
    return names;
  }

  const headers = authorization(config.accessToken);
  const conversations = await request(
    config.accountId +
      "/conversations?platform=instagram&fields=participants&limit=50",
    z.object({
      data: z.array(
        z.object({
          participants: z.object({ data: z.array(z.unknown()) }).nullish(),
        }),
      ),
    }),
    { headers },
  ).catch(() => null);

  for (const thread of conversations?.data ?? []) {
    for (const entry of thread.participants?.data ?? []) {
      const profile = participant.safeParse(entry).data;
      if (profile && missing.delete(instagramAddress(profile.id))) {
        names[instagramAddress(profile.id)] = "@" + profile.username;
      }
    }
  }

  // Bound requests if Meta omits users from the participant list.
  await Promise.all(
    [...missing].slice(0, 5).map(async (sender) => {
      const id = account.safeParse(sender.replace(/^instagram:/, "")).data;
      if (!id || instagramAddress(id) !== sender) {
        return;
      }

      const profile = await request(id + "?fields=id,username", participant, {
        headers,
      }).catch(() => null);

      if (profile?.id === id) {
        names[sender] = "@" + profile.username;
      }
    }),
  );

  return names;
}

export async function recentConversations(config: Config, since: number) {
  const params = new URLSearchParams({
    platform: "instagram",
    fields: "id,updated_time",
    limit: "10",
  });

  const result = await request(
    config.accountId + "/conversations?" + params,
    z.object({
      data: z.array(
        z.object({ id: z.string().min(1), updated_time: z.string() }),
      ),
    }),
    { headers: authorization(config.accessToken) },
  );

  return result.data.filter(
    (thread) => Date.parse(thread.updated_time) >= since,
  );
}

export async function conversationMessages(config: Config, id: string) {
  const params = new URLSearchParams({
    fields: "id,created_time,from,to,message",
    limit: "20",
  });

  const result = await request(
    encodeURIComponent(id) + "/messages?" + params,
    z.object({ data: z.array(z.unknown()) }),
    { headers: authorization(config.accessToken) },
  );

  return result.data;
}

export async function sendInstagram(
  config: Config,
  recipient: string,
  text: string,
) {
  const id = account.parse(recipient.replace(/^instagram:/, ""));
  if (recipient !== instagramAddress(id)) {
    throw Error("Invalid Instagram recipient");
  }

  const message = await request(
    config.accountId + "/messages",
    z.object({ message_id: z.string().min(1) }),
    {
      method: "POST",
      headers: {
        ...authorization(config.accessToken),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ recipient: { id }, message: { text } }),
    },
  );

  return instagramAddress(config.accountId) + ":" + message.message_id;
}
