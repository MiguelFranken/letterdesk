import { POST as gateway } from "@/app/api/mcp/gateway/route";
import { integrationAction } from "@/app/settings/integration-actions";
import { membership } from "@/db/schema";
import { eq } from "drizzle-orm";
const { subjectIds, revoke } = vi.hoisted(() => ({
  subjectIds: [] as string[],
  revoke:
    vi.fn<
      (id: string, options: { subject: { id: string } }) => Promise<void>
    >(),
}));
vi.mock("@vercel/connect", () => ({ revokeToken: revoke }));
vi.mock("@vercel/connect/eve", () => ({
  connect: (opts: {
    autoProvision: boolean;
    createSubject: () => { id: string };
  }) => ({
    startAuthorization: async ({ callbackUrl }: { callbackUrl: string }) => ({
      challenge: { url: callbackUrl },
    }),
    getToken: async () => {
      if (!opts.autoProvision) throw Error("Provisioning unavailable");
      subjectIds.push(opts.createSubject().id);
      return { token: "private-access" };
    },
  }),
}));
import { randomUUID } from "node:crypto";
import { expect, vi, test } from "vitest";
import { addMember, createTenant } from "./fixtures";
import { scoped } from "@/lib/db";
import { teams, agentServers, agentProfiles } from "@/db/schema";
import { updateAgent } from "@/app/settings/agent-actions";
import { GET } from "@/app/api/mcp/callback/route";
import { begin, finish, list, manage, invoke } from "@/lib/mcp/store";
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
  checkDestination: async (value: string) => new URL(value),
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

test("owner OAuth with PKCE, workspace-shared encrypted tools and removal", async () => {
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
  await addMember(tenant, team, owner.userId, true);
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
  const add = { name: "Schedule", url, clientId: "", direct: true };
  const location = await begin(owner, add);
  const params = new URL(location!.url).searchParams;
  expect(params.get("code_challenge_method")).toBe("S256");
  const state = params.get("state")!;
  const id = state.split(".")[0];
  const callback = (s = state) =>
    GET(new Request(origin + "/api/mcp/callback?code=ok&state=" + s));
  identity.mockReturnValue({ ...owner, userId: "stranger" });
  expect((await callback()).headers.get("location")).toContain("failed");
  identity.mockReturnValue(owner);
  expect((await callback(state + "x")).headers.get("location")).toContain(
    "failed",
  );
  expect((await callback()).headers.get("location")).toContain("connected");
  expect((await callback()).headers.get("location")).toContain("failed");
  const [saved] = await scoped(tenant, (tx) => tx.select().from(agentServers));
  expect(saved.config).not.toContain("private-access");
  const member = await addMember(tenant, other, randomUUID());
  expect(await list(member)).toMatchObject([{ id }]);
  await expect(manage(member, { kind: "remove", id })).rejects.toThrow(
    "Forbidden",
  );
  vi.stubEnv("LETTERDESK_EVE_SECRET", "a".repeat(36));
  const rpc = async (
    method: string,
    approved = false,
    key = process.env.LETTERDESK_EVE_SECRET,
  ) => {
    const req = new Request(
      origin + "/api/mcp/gateway?id=" + id + "&version=" + saved.version,
      {
        method: "POST",
        headers: {
          authorization: "Bearer " + key,
          "x-letterdesk-scope": JSON.stringify({
            ...member,
            thread: randomUUID(),
            server: "all",
            expires: Date.now() + 10000,
          }),
          "x-letterdesk-approved": approved ? "yes" : "no",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          method,
          id: method === "notification" ? undefined : 1,
          params: { name: "delete" },
        }),
      },
    );
    const response = await gateway(req);
    return response.status === 200 ? response.json() : response.status;
  };
  expect(await rpc("initialize", false, "bad")).toBe(401);
  expect(await rpc("initialize")).toMatchObject({
    result: { capabilities: { tools: {} } },
  });
  expect(await rpc("notification")).toBe(202);
  expect(await rpc("fake")).toHaveProperty("error");
  expect((await rpc("tools/list")).result.tools).toHaveLength(2);
  expect(await rpc("tools/call")).toHaveProperty("error");
  expect(JSON.stringify(await rpc("tools/call", true))).toContain("Saturday");

  const query = (name: string, approved = false) =>
    invoke(member, id, saved.version, { name, args: {}, approved });
  await expect(query("delete")).rejects.toThrow("Approval required");
  expect((await query("search", true))?.output).toContain("Saturday");
  await expect(
    manage(owner, {
      kind: "configure",
      id,
      name: add.name,
      version: saved.version,
      modes: [{ name: "delete", mode: "allow" }],
    }),
  ).rejects.toThrow("Approval required");
  await manage(owner, {
    kind: "configure",
    id,
    name: add.name,
    version: saved.version,
    modes: [{ name: "search", mode: "allow" }],
  });
  await expect(query("search", true)).rejects.toThrow("unavailable");
  const [fresh] = await list(member);
  expect(
    (await invoke(member, id, fresh.version))?.tools.map((t) => t.name),
  ).toEqual(["search"]);
  await expect(
    invoke(member, id, fresh.version, {
      name: "delete",
      args: {},
      approved: true,
    }),
  ).rejects.toThrow("Approval required");
  await scoped(tenant, (tx) =>
    tx.delete(membership).where(eq(membership.userId, member.userId)),
  );
  await expect(invoke(member, id, fresh.version)).rejects.toThrow("Forbidden");
  const second = await createTenant();
  const team2 = randomUUID();
  await scoped(second, (tx) =>
    tx.insert(teams).values({ tenantId: second, id: team2, name: "Other" }),
  );
  const outside = await addMember(second, team2, randomUUID(), true);
  await expect(invoke(outside, id, fresh.version)).rejects.toThrow(
    "Unknown integration",
  );
  await expect(manage(outside, { kind: "remove", id })).rejects.toThrow(
    "Unknown integration",
  );
  const ids = new Set<string>();
  for (const account of [owner, owner, outside]) {
    const start = await begin(account, { ...add, direct: false });
    const nonce = new URL(start!.url).searchParams.get("state")!;
    await expect(
      finish(account === owner ? outside : owner, nonce, "", null),
    ).rejects.toThrow("Unknown integration");
    expect(await finish(account, nonce, "", null)).toBe(true);
    ids.add(nonce.split(".")[0]);
  }
  expect(ids.size).toBe(3);
  const retryRemoval = await begin(owner, { ...add, direct: false });
  const retryState = new URL(retryRemoval!.url).searchParams.get("state")!;
  expect(await finish(owner, retryState, "", null)).toBe(true);
  const removeRetry = { kind: "remove" as const, id: retryState.split(".")[0] };
  revoke.mockRejectedValueOnce(Error("temporary"));
  expect(await manage(owner, removeRetry)).toContain("Retry removal");
  expect(
    (await list(owner, true)).find((s) => s.id === removeRetry.id)?.status,
  ).toBe("disabled");
  expect(await manage(owner, removeRetry)).toContain("removed");
  revoke.mockClear();
  const expired = await begin(owner, add);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 700000);
  try {
    expect(
      await finish(
        owner,
        new URL(expired!.url).searchParams.get("state")!,
        "ok",
        null,
      ),
    ).toBe(false);
  } finally {
    clock.mockRestore();
  }

  expect(new Set(subjectIds)).toHaveLength(4);
  expect(await list(owner)).toHaveLength(3);
  expect(await list(outside)).toHaveLength(1);
  await manage(owner, { kind: "remove", id: [...ids][0] });
  expect(revoke).toHaveBeenCalledOnce();
  expect(revoke.mock.calls[0][1].subject.id).toContain([...ids][0]);
  expect(await list(owner)).toHaveLength(2);
  expect(await list(outside)).toHaveLength(1);
  const denied = await begin(outside, add);
  expect(
    await finish(
      outside,
      new URL(denied!.url).searchParams.get("state")!,
      "",
      null,
      true,
    ),
  ).toBe(false);
  expect(await list(outside, true)).toContainEqual(
    expect.objectContaining({ status: "failed" }),
  );
  expect(await integrationAction({ kind: "test", id })).toHaveProperty(
    "message",
  );
  await integrationAction({ kind: "disable", id });
  const reconnect = await integrationAction({ kind: "authorize", id });
  expect(reconnect).toHaveProperty("location");
  const retry = new URL(
    ("location" in reconnect && reconnect.location?.url) || "",
  ).searchParams.get("state")!;
  expect(await finish(owner, retry, "ok", null)).toBe(true);
  expect(
    (await list(owner)).find((s) => s.id === id)?.tools.map((t) => t.mode),
  ).toEqual(["ask", "off"]);
  await manage(owner, { kind: "disable", id });
  await integrationAction({ kind: "add", ...add });
  identity.mockReturnValue({ ...owner, owner: false });
  await expect(integrationAction({ kind: "test", id })).rejects.toThrow(
    "Forbidden",
  );
  await expect(invoke(owner, id, fresh.version)).rejects.toThrow("unavailable");
  await manage(owner, { kind: "remove", id });
  vi.stubEnv("VERCEL_TARGET_ENV", "isolated-test-preview");
  expect(await list(outside)).toHaveLength(0);
});
