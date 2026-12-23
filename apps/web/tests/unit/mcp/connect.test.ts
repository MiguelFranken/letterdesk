import { randomUUID } from "node:crypto";

import { afterEach, it, expect, vi } from "vitest";
import { z } from "zod";

import { credentials, environment, subject } from "@/lib/mcp/credentials";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("provisions by URL with the installed Connect adapter, then revalidates one subject for different members", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "https://desk.example.org");
  vi.stubEnv(
    "VERCEL_OIDC_TOKEN",
    "test." +
      Buffer.from(
        JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }),
      ).toString("base64url") +
      ".test",
  );

  const row = {
    environment: environment(),
    provider: "connect" as const,
    scopes: [],
    id: randomUUID(),
    tenantId: randomUUID(),
    providerUid: "oauth/ld-test",
    url: "https://tools.example.org/mcp",
  };

  const callback = "https://desk.example.org/api/mcp/callback?state=test";
  const calls: Array<string> = [];
  const bodies: Array<{ returnUrl?: string }> = [];
  const subjects: Array<unknown> = [];
  vi.stubGlobal("fetch", async (raw: string, init: RequestInit) => {
    const path = new URL(raw).pathname;
    const body = z
      .looseObject({
        returnUrl: z.string().optional(),
        subject: z.unknown().optional(),
      })
      .parse(JSON.parse(z.string().parse(init.body)));

    calls.push(path);
    bodies.push(body);
    if (body.subject) {
      subjects.push(body.subject);
    }

    if (calls.length === 1) {
      return Response.json(
        { error: { code: "not_found", message: "Not found" } },
        { status: 404 },
      );
    }

    if (path.endsWith("/managed/oauth")) {
      return Response.json({ id: "scl_test" });
    }

    if (path.endsWith("/authorize/scl_test")) {
      return Response.json({
        url: "https://connect.vercel.com/authorize",
        deviceCode: "ABCD",
      });
    }

    if (path.endsWith("/token/scl_test")) {
      return Response.json({
        token: "opaque",
        expiresAt: Date.now() + 3_600_000,
      });
    }

    if (init.method === "DELETE") {
      return new Response(null, { status: 204 });
    }

    throw Error("Unexpected request");
  });

  const owner = credentials(row, "owner");
  expect(await owner.start(callback)).toEqual({
    url: "https://connect.vercel.com/authorize",
    code: "ABCD",
  });

  expect(await owner.access()).toBe("opaque");
  expect(await credentials(row, "member").access()).toBe("opaque");
  expect(await owner.revoke()).toBe(true);
  expect(bodies[1]).toMatchObject({
    serverUrl: row.url,
    projectUid: row.providerUid,
  });

  expect(bodies[2].returnUrl).toBe(callback);
  expect(subjects).toEqual(Array(5).fill(subject(row)));
  expect(subject(row).type).toBe("user");
  vi.stubEnv("VERCEL_TARGET_ENV", "isolated-test-preview");
  expect(() => credentials(row, "owner")).toThrow("Wrong deployment");
});
