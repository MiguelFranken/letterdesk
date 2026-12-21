import { randomUUID } from "node:crypto";
import { expect, vi, test } from "vitest";
import { createTenant } from "./fixtures";
import { scoped } from "@/lib/db";
import { teams, agentServers, agentProfiles } from "@/db/schema";
import { updateAgent } from "@/app/settings/agent-actions";
import { GET } from "@/app/api/mcp/callback/route";
import { lookup } from "@/lib/mcp/store";
import { isPublic, publicUrl } from "@/lib/mcp/network";
import { localTime } from "../../agent/instructions/time";

const { identity, remote } = vi.hoisted(() => ({
  identity:
    vi.fn<
      () => { tenant: string; team: string; owner: boolean; userId: string }
    >(),
  remote:
    vi.fn<(url: string | URL, options?: RequestInit) => Promise<Response>>(),
}));
vi.mock("@/lib/session", () => ({ identity, requireIdentity: identity }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/mcp/network", async (original) => ({
  ...(await original<typeof import("@/lib/mcp/network")>()),
  remoteFetch: remote,
}));

test("local calendar and HTTPS destinations", () => {
  expect(localTime(new Date("2026-03-29T01:30Z"), "Europe/Berlin")).toContain(
    "03:30",
  );
  expect(
    localTime(new Date("2026-03-29T01:30Z"), "America/New_York"),
  ).toContain("Saturday");
  for (const u of [
    "http://example.org",
    "https://127.0.0.1",
    "https://[::1]",
    "https://admin:x@example.org",
    "https://localhost",
  ])
    expect(() => publicUrl(u)).toThrow("public HTTPS");
  for (const ip of [
    "127.0.0.1",
    "::1",
    "10.0.0.1",
    "169.254.169.254",
    "::ffff:127.0.0.1",
  ])
    expect(isPublic(ip)).toBe(false);
  expect(isPublic("1.1.1.1")).toBe(true);
});

test("owner OAuth with PKCE, team-only encrypted tools and removal", async () => {
  const tenant = await createTenant(),
    team = randomUUID(),
    other = randomUUID(),
    owner = { tenant, team, userId: "owner", owner: true };
  await scoped(tenant, (tx) =>
    tx.insert(teams).values([
      { tenantId: tenant, id: team, name: "Sales" },
      { tenantId: tenant, id: other, name: "Service" },
    ]),
  );
  const origin = "https://letterdesk.example.org",
    server = "https://tools.example.org",
    url = server + "/mcp";
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("CONNECTOR_KEY", "a".repeat(64));
  const profile = {
    kind: "profile" as const,
    team,
    voice: "Kind",
    facts: "Hours",
  };
  identity.mockReturnValue({ ...owner, owner: false });
  await expect(updateAgent(profile)).rejects.toThrow("Forbidden");
  identity.mockReturnValue(owner);
  await updateAgent(profile);
  await updateAgent({ ...profile, voice: "Warm" });
  expect(
    await scoped(tenant, (tx) => tx.select().from(agentProfiles)),
  ).toMatchObject([{ voice: "Warm" }]);
  remote.mockImplementation(async (input, opts) => {
    const path = new URL(input).pathname;
    if (path.startsWith("/.well-known/oauth-protected-resource"))
      return Response.json({ resource: url, authorization_servers: [server] });
    if (path.startsWith("/.well-known/"))
      return Response.json({
        issuer: server,
        authorization_endpoint: server + "/authorize",
        token_endpoint: server + "/token",
        registration_endpoint: server + "/register",
        response_types_supported: ["code"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    if (path === "/register")
      return Response.json({
        ...JSON.parse(String(opts?.body)),
        client_id: "client",
        token_endpoint_auth_method: "none",
      });
    if (path === "/token") {
      if (!String(opts?.body).includes("code_verifier="))
        throw Error("Missing verifier");
      return Response.json({
        access_token: "private-access",
        token_type: "Bearer",
        refresh_token: "private-refresh",
      });
    }
    if (opts?.method !== "POST") return new Response(null, { status: 405 });
    const { id, method } = JSON.parse(String(opts.body));
    expect(new Headers(opts.headers).get("authorization")).toBe(
      "Bearer private-access",
    );
    if (!id && id !== 0) return new Response(null, { status: 202 });
    const result =
      method === "initialize"
        ? {
            protocolVersion: "2025-03-26",
            capabilities: { tools: {} },
            serverInfo: { name: "Test", version: "1" },
          }
        : method === "tools/list"
          ? {
              tools: ["search", "delete"].map((name) => ({
                name,
                inputSchema: { type: "object" },
                annotations: { readOnlyHint: name === "search" },
              })),
            }
          : { content: [{ type: "text", text: "Saturday" }] };
    return Response.json({ id, jsonrpc: "2.0", result });
  });
  const location = await updateAgent({
    kind: "connect",
    name: "Schedule",
    team,
    url,
    clientId: "",
  });
  const params = new URL(location!).searchParams;
  expect(params.get("code_challenge_method")).toBe("S256");
  const state = params.get("state")!;
  const id = state.split(".")[0];
  const callback = () =>
    GET(new Request(origin + "/api/mcp/callback?code=ok&state=" + state));
  identity.mockReturnValue({ ...owner, userId: "stranger" });
  expect((await callback()).headers.get("location")).toContain("failed");
  identity.mockReturnValue(owner);
  expect((await callback()).headers.get("location")).toContain("connected");
  expect((await callback()).headers.get("location")).toContain("failed");
  const [saved] = await scoped(tenant, (tx) => tx.select().from(agentServers));
  expect(saved.config).not.toContain("private-access");
  await expect(lookup(tenant, other, { server: id })).rejects.toThrow(
    "Not connected",
  );
  await expect(
    lookup(await createTenant(), team, { server: id }),
  ).rejects.toThrow("Not connected");
  expect(await lookup(tenant, team, { server: id })).toMatchObject([
    { name: "search" },
  ]);
  const query = (name: string) =>
    lookup(tenant, team, { server: id, call: { name, args: {} } });
  await expect(query("delete")).rejects.toThrow("Tool unavailable");
  expect(await query("search")).toContain("Saturday");
  await updateAgent({ kind: "remove", id, team });
  await expect(query("search")).rejects.toThrow("Not connected");
});
