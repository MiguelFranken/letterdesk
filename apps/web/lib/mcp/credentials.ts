import { revokeToken } from "@vercel/connect";
import { connect } from "@vercel/connect/eve";

import { authUrl } from "@/lib/api/origin";
import type { mcpConnectors } from "@letterdesk/database/schema";

import { checkDestination } from "./network";

export type Server = typeof mcpConnectors.$inferSelect;

function stage() {
  return (
    process.env.VERCEL_TARGET_ENV ?? process.env.VERCEL_ENV ?? "development"
  );
}

export function environment() {
  const origin = new URL(authUrl()).origin;

  return [process.env.VERCEL_PROJECT_ID ?? "local", stage(), origin].join(":");
}

export function subject(row: Pick<Server, "id" | "tenantId">) {
  return {
    type: "user" as const,
    issuer: new URL(authUrl()).origin,
    id: [stage(), row.tenantId, row.id].join(":"),
  };
}

interface Provider {
  start(callbackUrl: string): Promise<{ url: string; code?: string }>;

  access(): Promise<string>;
  revoke(): Promise<boolean>;
}

export function credentials(
  row: Pick<
    Server,
    | "id"
    | "tenantId"
    | "environment"
    | "provider"
    | "providerUid"
    | "url"
    | "scopes"
  >,
  member: string,
): Provider {
  if (row.environment !== environment()) {
    throw Error("Wrong deployment");
  }

  if (row.provider !== "connect" || !row.providerUid) {
    throw Error("Unsupported connector");
  }

  const connector = row.providerUid;
  const binding = subject(row);
  const adapter = connect({
    connector,
    autoProvision: true,
    tokenParams: row.scopes?.length ? { scopes: row.scopes } : undefined,
    validate: true,
    createSubject: () => binding,
  });

  const ctx = {
    connection: { url: row.url },
    principal: { type: "user" as const, id: member, issuer: binding.issuer },
  };

  return {
    async start(callbackUrl) {
      const { challenge } = await adapter.startAuthorization({
        ...ctx,
        callbackUrl,
      });

      if (!challenge.url) {
        throw Error("No consent URL");
      }

      return { url: challenge.url, code: challenge.userCode };
    },
    async access() {
      const { token } = await adapter.getToken(ctx);
      if (!token) {
        throw Error("No grant");
      }

      return token;
    },
    async revoke() {
      await revokeToken(connector, { subject: binding });

      return true;
    },
  };
}

export async function destination(value: string) {
  const url = await checkDestination(value);
  if (url.search) {
    throw Error("Remove query parameters");
  }

  return url;
}
