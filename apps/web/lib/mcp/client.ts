import {
  auth,
  type OAuthClientProvider,
  type OAuthDiscoveryState,
} from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { publicUrl, remoteFetch } from "./network";
export type Credentials = {
  client?: OAuthClientInformationMixed;
  tokens?: OAuthTokens;
  discovery?: OAuthDiscoveryState;
  pending?: { user: string; state: string; expires: number; verifier?: string };
};
export function provider(
  data: Credentials,
  redirect: (url: string) => void,
): OAuthClientProvider {
  const redirectUrl = new URL("/api/mcp/callback", process.env.BETTER_AUTH_URL)
    .href;
  return {
    redirectUrl,
    clientMetadata: {
      client_name: "Letterdesk",
      redirect_uris: [redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    state() {
      if (!data.pending) throw Error("Reconnect required");
      return data.pending.state;
    },
    clientInformation: () => data.client,
    saveClientInformation(client) {
      data.client = client;
    },
    discoveryState: () => data.discovery,
    saveDiscoveryState(state) {
      data.discovery = state;
    },
    tokens: () => data.tokens,
    saveTokens(tokens) {
      data.tokens = tokens;
    },
    redirectToAuthorization(url) {
      redirect(publicUrl(url).href);
    },
    saveCodeVerifier(verifier) {
      if (!data.pending) throw Error("Reconnect required");
      data.pending.verifier = verifier;
    },
    codeVerifier() {
      if (!data.pending?.verifier) throw Error("Missing verifier");
      return data.pending.verifier;
    },
  };
}
export async function authorize(url: string, data: Credentials, code?: string) {
  let location = "";
  const result = await auth(
    provider(data, (value) => {
      location = value;
    }),
    {
      serverUrl: publicUrl(url),
      authorizationCode: code,
      fetchFn: remoteFetch,
    },
  );
  if (code) {
    if (result !== "AUTHORIZED" || !data.tokens?.access_token)
      throw Error("OAuth failed");
    delete data.pending;
  } else if (
    !location ||
    !data.pending?.verifier ||
    new URL(location).searchParams.get("state") !== data.pending.state
  )
    throw Error("OAuth unavailable");
  return location;
}
export async function readServer(
  url: string,
  data: Credentials,
  call?: { name: string; args: Record<string, unknown> },
) {
  const client = new Client({ name: "Letterdesk", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(publicUrl(url), {
    fetch: remoteFetch,
    authProvider: provider(data, () => {
      throw Error("Reconnect required");
    }),
  });
  try {
    await client.connect(transport, { timeout: 10000 });
    const { tools } = await client.listTools({}, { timeout: 10000 });
    const safe = tools
      .filter(
        (t) =>
          t.annotations?.readOnlyHint === true &&
          !t.annotations.destructiveHint,
      )
      .slice(0, 30);
    if (!call)
      return safe.map((t) => ({
        name: t.name,
        description: t.description?.slice(0, 400),
        inputSchema: t.inputSchema,
      }));
    if (!safe.some((t) => t.name === call.name))
      throw Error("Tool unavailable");
    const result = await client.callTool(
      { name: call.name, arguments: call.args },
      undefined,
      { timeout: 10000 },
    );
    if (result.isError) throw Error("Tool failed");
    return JSON.stringify(result.structuredContent ?? result.content).slice(
      0,
      12000,
    );
  } finally {
    await client.close().catch(() => undefined);
  }
}
