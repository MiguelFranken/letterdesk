import { expect, vi, it, afterEach } from "vitest";
import workspace from "../../agent/connections/workspace";
import { context } from "../../agent/lib/context";
vi.mock("../../agent/lib/context", () => ({
  context: vi.fn<typeof context>(),
}));
vi.mock("eve/connections", async (orig) => ({
  ...(await orig<typeof import("eve/connections")>()),
  defineDynamic: (fn: unknown) => fn,
}));
afterEach(() => vi.unstubAllEnvs());
it("filters the live Eve catalog and requires explicit approval for each write", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://desk.example.org");
  const scope = JSON.stringify({ server: "all" });
  const current = { principalType: "user", attributes: { scope } };
  const resolve = workspace as unknown as (ctx: unknown) => Promise<
    Record<
      string,
      {
        approval: {
          request: (ctx: { toolName: string }) => string;
          prompt: (ctx: { toolName: string; input: unknown }) => string;
        };
        headers: (ctx: unknown) => Record<string, string>;
      }
    >
  >;
  const ctx = {
    session: { id: "session", auth: { current } },
    memo: (_: unknown, load: () => unknown) => load(),
  };
  vi.mocked(context).mockResolvedValue([
    {
      id: "a-b",
      name: "Team",
      version: "v1",
      tools: [
        { name: "read", mode: "allow", readOnly: true },
        { name: "edit", mode: "ask" },
        { name: "hidden", mode: "off" },
      ],
    },
    { id: "empty", tools: [] },
  ]);
  const result = await resolve(ctx);
  expect(Object.keys(result)).toEqual(["mcp_ab"]);
  const conn = result.mcp_ab;
  expect(conn).toMatchObject({
    instanceKey: "a-b:v1",
    tools: { allow: ["read", "edit"] },
  });
  expect(conn.approval.request({ toolName: "mcp_ab__read" })).toBe(
    "not-applicable",
  );
  expect(conn.approval.request({ toolName: "mcp_ab__edit" })).toBe(
    "user-approval",
  );
  expect(conn.approval.request({ toolName: "mcp_ab__hidden" })).toBe("denied");
  expect(
    conn.approval.prompt({ toolName: "mcp_ab__edit", input: { quantity: 1 } }),
  ).toContain("quantity");
  expect(conn.headers({})["x-letterdesk-approved"]).toBe("no");
  expect(conn.headers({ approval: {} })["x-letterdesk-approved"]).toBe("yes");
  current.principalType = "app";
  expect(await resolve(ctx)).toBeNull();
});
