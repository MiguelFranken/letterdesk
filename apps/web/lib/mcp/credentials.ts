import { connect } from "@vercel/connect/eve";
import { revokeToken } from "@vercel/connect";
import { authorize, type Credentials } from "./client";
import { checkDestination, remoteFetch } from "./network";
import type { agentServers } from "@/db/schema";

export type Server = typeof agentServers.$inferSelect;
function stage() {
  return (
    process.env.VERCEL_TARGET_ENV ?? process.env.VERCEL_ENV ?? "development"
  );
}
export function environment() {
  const origin = new URL(process.env.BETTER_AUTH_URL!).origin;
  return [process.env.VERCEL_PROJECT_ID ?? "local", stage(), origin].join(":");
}
export function subject(row: Server) {
  return {
    type: "user" as const,
    issuer: new URL(process.env.BETTER_AUTH_URL!).origin,
    id: [stage(), row.tenantId, row.id].join(":"),
  };
}
interface Provider {
  start(callbackUrl: string): Promise<{ url: string; code?: string }>;
  complete(code: string): Promise<void>;
  access(): Promise<string | undefined>;
  revoke(): Promise<boolean>;
}
export function credentials(
  row: Server,
  data: Credentials,
  member: string,
): Provider {
  if (row.environment !== environment()) throw Error("Wrong deployment");
  if (row.provider === "direct")
    return {
      start: async () => ({ url: await authorize(row.url, data) }),
      complete: async (code) => {
        if (!code) throw Error("Missing code");
        await authorize(row.url, data, code);
      },
      access: async () => {
        if (!data.tokens?.access_token) throw Error("No grant");
        return undefined;
      },
      async revoke() {
        const endpoint = (
          data.discovery?.authorizationServerMetadata as
            | { revocation_endpoint?: string }
            | undefined
        )?.revocation_endpoint;
        if (!data.tokens) return true;
        if (!endpoint || !data.client) return false;
        for (const token of [
          data.tokens.refresh_token,
          data.tokens.access_token,
        ]) {
          if (!token) continue;
          const response = await remoteFetch(endpoint, {
            method: "POST",
            body: new URLSearchParams({
              client_id: data.client.client_id,
              token,
            }),
          });
          if (!response.ok) return false;
        }
        return true;
      },
    };
  const connector = row.connector!;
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
      if (!challenge.url) throw Error("No consent URL");
      return { url: challenge.url, code: challenge.userCode };
    },
    async complete() {
      /* The verified token lookup below confirms the consent. */
    },
    async access() {
      const { token } = await adapter.getToken(ctx);
      if (!token) throw Error("No grant");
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
  if (url.search) throw Error("Remove query parameters");
  return url;
}
