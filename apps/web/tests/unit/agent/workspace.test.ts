import type * as originalModule from "eve/connections";
import { expect, vi, it, afterEach } from "vitest";

import workspace from "@/agent/connections/workspace";
import { context } from "@/agent/lib/context";

vi.mock("@/agent/lib/context", async (original) => ({
  ...(await original<object>()),
  context: vi.fn<typeof context>(),
}));

vi.mock("eve/connections", async (orig) => ({
  ...(await orig<typeof originalModule>()),
  defineDynamic: (fn: unknown) => fn,
}));

afterEach(() => vi.unstubAllEnvs());
it("filters the live Eve catalog and enforces chat permissions", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://desk.example.org");
  const scope = JSON.stringify({ server: "all" });
  const current = {
    principalId: "workspace.alex",
    authenticator: "letterdesk",
    principalType: "user",
    attributes: { scope },
  };

  const resolve = workspace as unknown as (ctx: unknown) => Promise<
    Record<
      string,
      {
        approval: {
          response: (ctx: {
            request: { principal: typeof current | null };
            response: { principal: typeof current };
          }) => { status: string };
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

  const id = "01234567-89ab-4cde-8fed-0123456789ab";
  vi.mocked(context).mockResolvedValue([
    {
      id,
      name: "Team",
      version: "v1",
      tools: [
        { name: "read", mode: "allow", readOnly: true },
        { name: "modify", mode: "chat", readOnly: false },
        { name: "edit", mode: "ask", readOnly: false },
        { name: "find_workshops", mode: "ask", readOnly: true },
        { name: "hidden", mode: "off", readOnly: false },
      ],
    },
    { id: "empty", name: "Empty", version: "v1", tools: [] },
  ]);

  const result = await resolve(ctx);
  const [slug] = Object.keys(result);
  expect(Object.keys(result)).toEqual(["mcp-" + id.replaceAll("-", "")]);
  expect(slug).toMatch(/^[a-z][a-z0-9-]{0,63}$/);
  const conn = result[slug];
  expect(conn).toMatchObject({
    instanceKey: id + ":v1",
    tools: { allow: ["read", "modify", "edit", "find_workshops"] },
  });

  expect(conn.approval.request({ toolName: slug + "__modify" })).toBe(
    "not-applicable",
  );

  expect(conn.approval.request({ toolName: slug + "__read" })).toBe(
    "not-applicable",
  );

  expect(conn.approval.request({ toolName: slug + "__find_workshops" })).toBe(
    "user-approval",
  );

  expect(conn.approval.request({ toolName: slug + "__edit" })).toBe(
    "user-approval",
  );

  expect(conn.approval.request({ toolName: slug + "__hidden" })).toBe("denied");
  expect(
    conn.approval.prompt({ toolName: slug + "__edit", input: { quantity: 1 } }),
  ).toContain("quantity");

  const answer = (principal: typeof current) =>
    conn.approval.response({
      request: { principal: current },
      response: { principal },
    }).status;

  expect(answer(current)).toBe("allowed");
  expect(answer({ ...current, principalId: "workspace.pat" })).toBe("rejected");
  expect(answer({ ...current, principalId: "another.alex" })).toBe("rejected");
  expect(answer({ ...current, principalType: "app" })).toBe("rejected");
  expect(conn.headers({})["x-letterdesk-approved"]).toBe("no");
  expect(conn.headers({ approval: {} })["x-letterdesk-approved"]).toBe("yes");
  current.principalType = "app";
  expect(await resolve(ctx)).toBeNull();
});
