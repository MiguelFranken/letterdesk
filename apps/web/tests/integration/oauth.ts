import { createHash, randomBytes } from "node:crypto";
import { expect } from "vitest";
import { POST, GET } from "@/app/api/auth/[...all]/route";
import { POST as mcp } from "@/app/api/mcp/route";
import { GET as metadata } from "@/app/.well-known/oauth-authorization-server/api/auth/route";
import { disconnect } from "@/lib/api/access";
export async function connectApp(origin: string, cookie: string, user: string) {
  const base = origin + "/api/auth/oauth2/";
  const resource = origin + "/api/mcp";
  const info = await (
    await metadata(
      new Request(origin + "/.well-known/oauth-authorization-server/api/auth"),
    )
  ).json();
  expect(info.issuer).toBe(origin + "/api/auth");
  const redirect_uri = "https://example.org/callback";
  const scope = "threads:read";
  const send = (path: string, body: object, session = false) =>
    POST(
      new Request(base + path, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(session ? { cookie, origin } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
  const registration = await send("register", {
    redirect_uris: [redirect_uri],
    client_name: "Test app",
    grant_types: ["authorization_code"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
    scope,
  });
  const registered = await registration.json();
  expect(registered).toHaveProperty("client_id");
  const client_id = registered.client_id;
  const code_verifier = randomBytes(48).toString("base64url");
  const code_challenge = createHash("sha256")
    .update(code_verifier)
    .digest("base64url");
  const request = new URLSearchParams({
    client_id,
    redirect_uri,
    scope,
    resource,
    response_type: "code",
    code_challenge,
    code_challenge_method: "S256",
    state: "test",
  });
  const auth = await GET(
    new Request(base + "authorize?" + request, {
      headers: { cookie, accept: "text/html" },
    }),
  );
  const location = auth.headers.get("location") ?? (await auth.text());
  expect(location).toContain("/oauth/consent");
  const consent = await send(
    "consent",
    { accept: true, oauth_query: new URL(location, origin).search.slice(1) },
    true,
  );
  const approved = await consent.json();
  expect(approved).toHaveProperty("url");
  const code = new URL(approved.url).searchParams.get("code")!;
  const exchange = await POST(
    new Request(base + "token", {
      method: "POST",
      body: new URLSearchParams({
        client_id,
        code,
        redirect_uri,
        code_verifier,
        resource,
        grant_type: "authorization_code",
      }),
    }),
  );
  const result = await exchange.json();
  expect(result).toHaveProperty("access_token");
  const invoke = (method: string, params = {}) =>
    mcp(
      new Request(resource, {
        method: "POST",
        headers: {
          authorization: "Bearer " + result.access_token,
          accept: "application/json, text/event-stream",
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
    );
  const list = await invoke("tools/list");
  expect(list.status).toBe(200);
  expect(
    (await list.json()).result.tools
      .map((t: { name: string }) => t.name)
      .sort(),
  ).toEqual(["get_thread", "list_threads"]);
  const call = await invoke("tools/call", {
    name: "list_threads",
    arguments: { needsReply: true },
  });
  expect((await call.json()).result.structuredContent.items).toEqual([]);
  await disconnect(user, client_id);
  expect((await invoke("tools/list")).status).toBe(401);
}
