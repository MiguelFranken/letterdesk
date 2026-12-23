import { Resend } from "resend";
import { z } from "zod";

import type { Channel } from "./catalog";
import { channelStore } from "./store";

export const legacyTenant = "00000000-0000-4000-8000-000000000001";
export const configSchema = z
  .object({
    address: z.email().max(254).toLowerCase(),
    apiKey: z.string().regex(/^re_[A-Za-z0-9_-]{12,256}$/),
    mode: z.enum(["manual", "webhook", "bridge"]),
    secret: z.string().max(512),
  })
  .refine((c) =>
    c.mode === "manual"
      ? !c.secret
      : c.mode === "bridge"
        ? c.secret.length >= 32
        : /^whsec_[A-Za-z0-9+/=_-]{12,}$/.test(c.secret),
  );

export type Config = z.infer<typeof configSchema>;
export const resendAdapter = {
  kind: "resend" as const,
  client: (config: Config) => new Resend(config.apiKey),
  validate: configSchema,
  fields: (input: FormData, saved?: Config) => {
    const mode = input.get("mode");

    return {
      mode,
      address: input.get("address"),
      apiKey: input.get("apiKey") || saved?.apiKey,
      secret:
        mode === "manual"
          ? ""
          : input.get("secret") ||
            (saved && mode === saved.mode ? saved.secret : ""),
    };
  },
  summary: (config: Config, enabled: boolean, version: string): Channel => ({
    address: config.address,
    enabled,
    version,
    mode: config.mode,
    hasSecret: !!config.secret,
  }),
};

export const { readChannel, active, saveChannel, writeChannel } =
  channelStore(resendAdapter);
