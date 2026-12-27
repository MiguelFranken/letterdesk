import { eq } from "drizzle-orm";
import { z } from "zod";

import { connectorAction } from "@/actions/settings/connectors";
import { POST as gateway } from "@/app/api/mcp/gateway/route";
import type * as originalModule from "@/lib/mcp/network";
import {
  membership,
  teams,
  mcpConnectors,
  agentProfiles,
} from "@letterdesk/database/schema";

const { subjectIds, revoke } = vi.hoisted(() => ({
  subjectIds: [] as Array<string>,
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
      if (!opts.autoProvision) {
        throw Error("Provisioning unavailable");
      }

      subjectIds.push(opts.createSubject().id);

      return { token: "private-access" };
    },
  }),
}));
import { randomUUID } from "node:crypto";

import { expect, vi, test } from "vitest";

import { updateAgent } from "@/actions/settings/profile";
import { localTime } from "@/agent/instructions/time";
import { GET } from "@/app/api/mcp/callback/route";
import { scoped } from "@/lib/db";
import { isPublic, publicUrl } from "@/lib/mcp/network";
import { begin, finish, list, manage, invoke } from "@/lib/mcp/store";

import { signedIn, addMember, createTenant } from "../support/fixtures";

const { identity, remote } = vi.hoisted(() => ({
  identity:
    vi.fn<
      () => { tenant: string; team: string; owner: boolean; userId: string }
    >(),
  remote:
    vi.fn<(url: string | URL, options?: RequestInit) => Promise<Response>>(),
}));

vi.mock("@/lib/workspace/session", () => ({
  currentSession: () => ({ session: { id: "local-session" } }),
  identity,
  requireIdentity: identity,
}));

vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/mcp/network", async (original) => ({
  ...(await original<typeof originalModule>()),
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
  ]) {
    expect(() => publicUrl(u)).toThrow("public HTTPS");
  }

  for (const ip of [
    "127.0.0.1",
    "::1",
    "10.0.0.1",
    "169.254.169.254",
    "::ffff:127.0.0.1",
  ]) {
    expect(isPublic(ip)).toBe(false);
  }

  expect(isPublic("1.1.1.1")).toBe(true);
});

test("owner OAuth with Connect, workspace-shared tools and removal", async () => {
  const tenant = await createTenant();
  const team = randomUUID();
  const other = randomUUID();
  const owner = { tenant, team, userId: "owner", owner: true };
  await scoped(tenant, (tx) =>
    tx.insert(teams).values([
      { tenantId: tenant, id: team, name: "Sales" },
      { tenantId: tenant, id: other, name: "Service" },
    ]),
  );

  await addMember(tenant, team, owner.userId, true);
  await signedIn(owner);
  const origin = "https://letterdesk.example.org";
  const server = "https://tools.example.org";
  const url = server + "/mcp";
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("VAULT_KEY", "a".repeat(64));
  const profile = {
    kind: "profile" as const,
    team,
    voice: "Kind",
    facts: "Hours",
  };

  identity.mockReturnValue(
    await signedIn(await addMember(tenant, team, randomUUID())),
  );

  await expect(updateAgent(profile)).rejects.toThrow("Forbidden");
  identity.mockReturnValue(owner);
  await updateAgent(profile);
  await updateAgent({ ...profile, voice: "Warm" });
  expect(
    await scoped(tenant, (tx) => tx.select().from(agentProfiles)),
  ).toMatchObject([{ voice: "Warm" }]);

  let searchAnnotations:
    | { readOnlyHint?: boolean; destructiveHint?: boolean }
    | undefined = { readOnlyHint: true };

  remote.mockImplementation(async (_input, opts) => {
    if (opts?.method !== "POST") {
      return new Response(null, { status: 405 });
    }

    const { id, method } = JSON.parse(z.string().parse(opts.body));
    expect(new Headers(opts.headers).get("authorization")).toBe(
      "Bearer private-access",
    );

    if (!id && id !== 0) {
      return new Response(null, { status: 202 });
    }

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
                annotations: name === "search" ? searchAnnotations : undefined,
              })),
            }
          : { content: [{ type: "text", text: "Saturday" }] };

    return Response.json({ id, jsonrpc: "2.0", result });
  });

  const add = { name: "Schedule", url };
  const location = await begin(owner, add);
  const params = new URL(location!.url).searchParams;

  const state = params.get("state")!;
  const id = state.split(".")[0];
  const callback = (s = state) =>
    GET(new Request(origin + "/api/mcp/callback?code=ok&state=" + s));

  identity.mockReturnValue({ ...owner, userId: "stranger" });
  expect((await callback()).headers.get("set-cookie")).toContain("mcp.failed");

  identity.mockReturnValue(owner);
  expect((await callback(state + "x")).headers.get("set-cookie")).toContain(
    "mcp.failed",
  );

  const success = await callback();
  expect(success.headers.get("location")).toBe("/inbox");
  expect(success.headers.get("set-cookie")).toContain("mcp.connected");
  expect((await callback()).headers.get("set-cookie")).toContain("mcp.failed");

  const [saved] = await scoped(tenant, (tx) => tx.select().from(mcpConnectors));
  expect(saved.config).toBe("");
  expect(saved.tools.map((t) => t.mode)).toEqual(["allow", "chat"]);
  await expect(
    connectorAction({ ...add, kind: "add", direct: true } as Parameters<
      typeof connectorAction
    >[0]),
  ).rejects.toThrow(/direct/);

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
            expires: Date.now() + 10_000,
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

    const result: unknown =
      response.status === 200 ? await response.json() : response.status;

    return result;
  };

  expect(await rpc("initialize", false, "bad")).toBe(401);
  expect(await rpc("initialize")).toMatchObject({
    result: { capabilities: { tools: {} } },
  });

  expect(await rpc("notification")).toBe(202);
  expect(await rpc("fake")).toHaveProperty("error");
  const listed = z
    .object({ result: z.object({ tools: z.array(z.unknown()) }) })
    .parse(await rpc("tools/list"));

  expect(listed.result.tools).toHaveLength(2);
  expect(JSON.stringify(await rpc("tools/call"))).toContain("Saturday");
  expect(JSON.stringify(await rpc("tools/call", true))).toContain("Saturday");

  const query = (name: string, approved = false) =>
    invoke(member, id, saved.version, { name, args: {}, approved });

  expect((await query("delete"))?.output).toContain("Saturday");
  expect((await query("search"))?.output).toContain("Saturday");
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
    "Unknown connector",
  );

  await expect(manage(outside, { kind: "remove", id })).rejects.toThrow(
    "Unknown connector",
  );

  const ids = new Set<string>();
  for (const account of [owner, owner, outside]) {
    const start = await begin(account, add);
    const nonce = new URL(start!.url).searchParams.get("state")!;
    await expect(
      finish(account === owner ? outside : owner, nonce),
    ).rejects.toThrow("Unknown connector");

    expect(await finish(account, nonce)).toBe(true);
    ids.add(nonce.split(".")[0]);
  }

  expect(ids.size).toBe(3);
  const retryRemoval = await begin(owner, add);
  const retryState = new URL(retryRemoval!.url).searchParams.get("state")!;
  expect(await finish(owner, retryState)).toBe(true);
  const removeRetry = { kind: "remove" as const, id: retryState.split(".")[0] };
  revoke.mockRejectedValueOnce(Error("temporary"));
  expect(await manage(owner, removeRetry)).toContain("Retry removal");
  expect(
    (await list(owner, true)).find((s) => s.id === removeRetry.id)?.status,
  ).toBe("disabled");

  expect(await manage(owner, removeRetry)).toContain("removed");
  revoke.mockClear();
  const expired = await begin(owner, add);
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now() + 700_000);
  try {
    expect(
      await finish(owner, new URL(expired!.url).searchParams.get("state")!),
    ).toBe(false);
  } finally {
    clock.mockRestore();
  }

  expect(new Set(subjectIds)).toHaveLength(5);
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

      true,
    ),
  ).toBe(false);

  expect(await list(outside, true)).toContainEqual(
    expect.objectContaining({ status: "failed" }),
  );

  expect(await connectorAction({ kind: "test", id })).toHaveProperty("message");
  await connectorAction({ kind: "disable", id });
  const reconnect = await connectorAction({ kind: "authorize", id });
  expect(reconnect).toHaveProperty("location");
  const retry = new URL(
    ("location" in reconnect && reconnect.location?.url) || "",
  ).searchParams.get("state")!;

  expect(await finish(owner, retry)).toBe(true);
  expect(
    (await list(owner)).find((s) => s.id === id)?.tools.map((t) => t.mode),
  ).toEqual(["allow", "off"]);

  searchAnnotations = undefined;
  await scoped(tenant, (tx) =>
    tx
      .update(mcpConnectors)
      .set({
        tools: [
          { name: "search", mode: "allow", readOnly: true, reviewedRead: true },
          { name: "delete", mode: "off", readOnly: false },
        ],
      })
      .where(eq(mcpConnectors.id, id)),
  );

  await manage(owner, { kind: "test", id });
  const trusted = (await list(owner)).find((s) => s.id === id)!;
  const lookup = () =>
    invoke(owner, id, trusted.version, {
      name: "search",
      approved: false,
      args: {},
    });

  expect((await lookup())?.output).toContain("Saturday");
  searchAnnotations = { readOnlyHint: true, destructiveHint: true };
  expect(await lookup()).toBeNull();
  await manage(owner, { kind: "test", id });
  expect((await list(owner)).find((s) => s.id === id)?.tools[0].mode).toBe(
    "off",
  );

  await manage(owner, { kind: "disable", id });
  await connectorAction({ kind: "add", ...add });
  identity.mockReturnValue(
    await signedIn(await addMember(tenant, team, randomUUID())),
  );

  await expect(connectorAction({ kind: "test", id })).rejects.toThrow(
    "Forbidden",
  );

  await expect(invoke(owner, id, fresh.version)).rejects.toThrow("unavailable");
  await manage(owner, { kind: "remove", id });
  vi.stubEnv("VERCEL_TARGET_ENV", "isolated-test-preview");
  expect(await list(outside)).toHaveLength(0);
});
