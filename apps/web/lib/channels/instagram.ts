import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import { channels, instagramRoutes } from "@letterdesk/database/schema";

import { db, scoped } from "../db";
import { seal } from "../workspace/vault";
import { channelReader } from "./store";

const account = z.string().regex(/^\d{1,32}$/);
const token = z.string().min(20).max(4096).regex(/^\S+$/);
const configSchema = z.object({
  accountId: account,
  username: z.string().min(1),
  accessToken: z.union([token, z.literal("")]),
});

type Config = z.infer<typeof configSchema>;

export function instagramAddress(id: string) {
  return "instagram:" + id;
}

export const instagram = channelReader({
  kind: "instagram",
  validate: configSchema,
  summary({ accountId, username }: Config, enabled, version) {
    return { accountId, username, enabled, version };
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
      .where(
        and(
          eq(instagramRoutes.accountId, accountId),
          sql`not public.erasure_fenced(${instagramRoutes.tenantId})`,
        ),
      );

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

export async function unsubscribe(config: Config) {
  // A retry can follow a successful DELETE whose response was lost.
  if ((await checkFields(config)) !== "missing") {
    await subscription(config, false);
  }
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
  app_id: account.optional(),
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
  const app = entries.find((item) => (item?.id ?? item?.app_id) === appId);
  if (!app) {
    return entries.some((item) => !item?.id && !item?.app_id)
      ? "unknown"
      : "missing";
  }

  if (!app.subscribed_fields) {
    return "unlisted";
  }

  if (!app.subscribed_fields.includes("messages")) {
    return "missing";
  }

  return app.subscribed_fields.includes("standby") ? "subscribed" : "primary";
}

async function checkCallback() {
  const id = account.parse(process.env.META_APP_ID);
  const secret = z.string().min(16).parse(process.env.META_APP_SECRET);
  const field = z.union([z.string(), z.object({ name: z.string() })]);
  const subscription = z.object({
    object: z.string(),
    active: z.boolean(),
    callback_url: z.string(),
    fields: z.array(field),
  });

  const result = await request(
    id + "/subscriptions",
    z.object({ data: z.array(subscription) }),
    { headers: authorization(id + "|" + secret) },
  );

  const expected = new URL(
    "/api/webhooks/instagram",
    process.env.BETTER_AUTH_URL,
  );

  const webhook = result.data.find((entry) => entry.object === "instagram");
  if (!webhook?.active || webhook.callback_url !== expected.href) {
    return "inactive";
  }

  const fields = new Set(
    webhook.fields.map((item) => (typeof item === "string" ? item : item.name)),
  );

  if (!fields.has("messages")) {
    return "missing";
  }

  return fields.has("standby") ? "active" : "primary";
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
    const [fields, inbox, callback] = await Promise.all([
      checkFields(config).catch(diagnosticFailure),
      checkInbox(config).catch(diagnosticFailure),
      checkCallback().catch(diagnosticFailure),
    ]);

    // Only fixed status labels and numeric Graph codes leave the server.
    return [renewal, fields, inbox, callback].join(".");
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
      config: seal(tenant, "instagram", data),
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

const participant = z.object({
  id: account,
  username: z.string().regex(/^[a-zA-Z0-9._]{1,30}$/),
  profile_pic: z.string().nullish(),
});

export async function lookupProfiles(config: Config, senders: Array<string>) {
  const headers = authorization(config.accessToken);
  const profiles = new Map<string, z.infer<typeof participant>>();
  const missing = new Set(senders);

  // The profile endpoint supplies pictures. Keep cold inbox loads bounded.
  await Promise.all(
    senders.slice(0, 5).map(async (sender) => {
      const id = account.safeParse(sender.replace(/^instagram:/, "")).data;
      if (!id || instagramAddress(id) !== sender) {
        return;
      }

      const profile = await request(
        id + "?fields=id,username,profile_pic",
        participant,
        { headers },
      ).catch(() => null);

      if (profile?.id === id) {
        profiles.set(sender, profile);
        missing.delete(sender);
      }
    }),
  );

  if (!missing.size) {
    return profiles;
  }

  // Some accounts allow reading the handle only through participants.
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
      if (profile && missing.has(instagramAddress(profile.id))) {
        profiles.set(instagramAddress(profile.id), profile);
      }
    }
  }

  return profiles;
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
