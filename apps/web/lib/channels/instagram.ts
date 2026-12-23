import { z } from "zod";

import { channelStore } from "./store";

const account = z.string().regex(/^\d{1,32}$/);
const configSchema = z.object({
  accountId: account,
  accessToken: z.string().trim().min(20).max(4096).regex(/^\S+$/),
  appSecret: z.string().trim().min(16).max(256),
  verifyToken: z
    .string()
    .trim()
    .regex(/^[\w-]{16,128}$/),
});

type Config = z.infer<typeof configSchema>;
export type InstagramSummary = Pick<Config, "accountId"> & {
  enabled: boolean;
  version: string;
};

export function instagramAddress(id: string) {
  return "instagram:" + id;
}

export const instagramAdapter = {
  kind: "instagram" as const,
  validate: configSchema,
  verify: verifyAccount,
  fields(input: FormData, saved?: Config) {
    const accountId = input.get("accountId");
    const previous = accountId === saved?.accountId ? saved : undefined;

    return {
      accountId,
      accessToken: input.get("accessToken") || previous?.accessToken,
      appSecret: input.get("appSecret") || previous?.appSecret,
      verifyToken: input.get("verifyToken") || previous?.verifyToken,
    };
  },
  summary({ accountId }: Config, enabled: boolean, version: string) {
    return { accountId, enabled, version };
  },
};

export const instagram = channelStore(instagramAdapter);

const graph = "https://graph.instagram.com/v25.0/";

async function request<T>(
  config: Config,
  path: string,
  schema: z.ZodType<T>,
  body?: unknown,
) {
  const response = await fetch(graph + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + config.accessToken,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw Error("Instagram request failed");
  }

  return schema.parse(await response.json());
}

async function verifyAccount(config: Config) {
  const profile = await request(
    config,
    "me?fields=user_id",
    z.object({ user_id: account }),
  );

  return profile.user_id === config.accountId;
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
    config,
    config.accountId + "/messages",
    z.object({ message_id: z.string().min(1) }),
    { recipient: { id }, message: { text } },
  );

  return instagramAddress(config.accountId) + ":" + message.message_id;
}
