import { createHash, randomBytes } from "node:crypto";

import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type * as originalModule from "next/server";
import { expect, vi } from "vitest";
import { z } from "zod";

import { scoped } from "@/lib/db";
import { messages } from "@letterdesk/database/schema";

vi.mock("next/server", async (original) => ({
  ...(await original<typeof originalModule>()),
  connection: async () => {},
}));
import { GET as metadata } from "@/app/.well-known/oauth-authorization-server/api/auth/route";
import { POST, GET } from "@/app/api/auth/[...all]/route";
import { POST as mcp } from "@/app/api/mcp/route";
import { disconnect } from "@/lib/api/access";

export async function connectApp(
  origin: string,
  cookie: string,
  user: string,
  tenant: string,
  write = false,
) {
  const base = origin + "/api/auth/oauth2/";
  const resource = origin + "/api/mcp";
  const info = z
    .object({ issuer: z.string() })
    .parse(
      await (
        await metadata(
          new Request(
            origin + "/.well-known/oauth-authorization-server/api/auth",
          ),
        )
      ).json(),
    );

  expect(info.issuer).toBe(origin + "/api/auth");
  const redirect_uri = "https://example.org/callback";
  const scope = write
    ? "threads:read messages:read drafts:write"
    : "threads:read";

  const send = (path: string, body: object, session = false) =>
    POST(
      new Request(base + path, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(session && { cookie, origin }),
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

  const registered = z
    .object({ client_id: z.string() })
    .parse(await registration.json());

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

  const approved = z.object({ url: z.string() }).parse(await consent.json());
  expect(approved).toHaveProperty("url");
  const code = new URL(approved.url).searchParams.get("code");
  if (!code) {
    throw Error("Missing authorization code");
  }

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

  const result = z
    .object({ access_token: z.string() })
    .parse(await exchange.json());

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

  const client = new Client({ name: "External client", version: "1" });
  const transport = new StreamableHTTPClientTransport(new URL(resource), {
    requestInit: {
      headers: { authorization: "Bearer " + result.access_token },
    },
    fetch: async (input, init) => {
      const req = new Request(input, init);
      if (req.method !== "POST") {
        return new Response(null, { status: 405 });
      }

      return mcp(req);
    },
  });

  await client.connect(transport);
  try {
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(names).toEqual(
      write
        ? ["create_draft", "get_thread", "list_messages", "list_threads"]
        : ["get_thread", "list_threads"],
    );

    const call = await client.callTool({
      name: "list_threads",
      arguments: { needsReply: true },
    });

    expect(call.structuredContent).toMatchObject({ items: [] });
    if (write) {
      const threadId = crypto.randomUUID();
      const sourceId = crypto.randomUUID();
      await scoped(tenant, (tx) =>
        tx.insert(messages).values({
          tenantId: tenant,
          id: sourceId,
          thread: threadId,
          subject: "Question",
          body: "test",
          sender: "test@example.org",
          recipient: "box@example.org",
          status: "received",
        }),
      );

      const reply = await client.callTool({
        name: "create_draft",
        arguments: {
          threadId,
          sourceId,
          text: "A suggestion",
          requestId: crypto.randomUUID(),
        },
      });

      expect(reply.structuredContent).toHaveProperty("version");
      expect(
        await scoped(tenant, (tx) => tx.select().from(messages)),
      ).toHaveLength(1);
    }
  } finally {
    await client.close();
  }

  await disconnect(user, client_id);
  expect((await invoke("tools/list")).status).toBe(401);
}
