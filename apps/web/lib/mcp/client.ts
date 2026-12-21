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
import type { Tool } from "@modelcontextprotocol/sdk/types.js";
export type Call = {
  name: string;
  args: Record<string, unknown>;
  approved: boolean;
};
export async function readServer(
  url: string,
  data: Credentials,
  bearer?: string,
  call?: Call,
) {
  const client = new Client({ name: "Letterdesk", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(publicUrl(url), {
    fetch: remoteFetch,
    ...(bearer
      ? { requestInit: { headers: { Authorization: "Bearer " + bearer } } }
      : {
          authProvider: provider(data, () => {
            throw Error("Reconnect required");
          }),
        }),
  });
  try {
    await client.connect(transport, { timeout: 10000 });
    const tools: Tool[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await client.listTools({ cursor }, { timeout: 10000 });
      for (const tool of result.tools) {
        if (
          tools.length >= 500 ||
          !/^[a-zA-Z0-9._-]{1,128}$/.test(tool.name) ||
          tools.some((t) => t.name === tool.name) ||
          JSON.stringify(tool.inputSchema).length > 32000
        )
          continue;
        tools.push({
          name: tool.name,
          description: tool.description?.slice(0, 600),
          inputSchema: tool.inputSchema,
          annotations: {
            readOnlyHint:
              tool.annotations?.readOnlyHint === true &&
              !tool.annotations.destructiveHint,
          },
        });
      }
      cursor = result.nextCursor;
      if (!cursor) break;
    }
    const secrets = [
      bearer,
      data.tokens?.access_token,
      data.tokens?.refresh_token,
      data.client?.client_secret,
    ];
    function check(value: unknown) {
      const text = JSON.stringify(value);
      if (text.length > 1000000 || secrets.some((s) => s && text.includes(s)))
        throw Error("Unsafe response");
    }
    check(tools);
    if (!call) return { tools };
    const tool = tools.find((t) => t.name === call.name);
    if (!tool || (!call.approved && !tool.annotations?.readOnlyHint))
      throw Error("Approval required");
    const result = await client.callTool(
      { name: call.name, arguments: call.args },
      undefined,
      { timeout: 15000 },
    );
    if (result.isError) throw Error("Tool failed");
    const output = result.structuredContent ?? result.content;
    check(output);
    return { tools, output: JSON.stringify(output).slice(0, 24000) };
  } finally {
    await client.close().catch(() => undefined);
  }
}
