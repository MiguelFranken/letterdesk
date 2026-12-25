import { randomUUID } from "node:crypto";

import { test, vi, expect } from "vitest";
import { z } from "zod";

import { confirmAddress, onboard } from "@/actions/auth";
import { changeTeam } from "@/actions/teams";
import { POST } from "@/app/api/auth/[...all]/route";
import { identity } from "@/lib/workspace/session";

import { connectApp } from "../support/oauth";

const headers = vi.hoisted(() => vi.fn<() => Headers>());
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn<(path: string) => void>(),
}));

vi.mock("next/headers", () => ({ headers }));
const origin = "http://localhost:3000";

function request(path: string, body: object, source = origin) {
  return POST(
    new Request(origin + "/api/auth/" + path, {
      method: "POST",
      headers: {
        origin: source,
        "content-type": "application/json",
        "x-real-ip": "127.0.0.1",
      },
      body: JSON.stringify(body),
    }),
  );
}

test("registration requires a confirmed address before onboarding and sign-out revokes access", async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("BETTER_AUTH_SECRET", randomUUID());
  vi.stubEnv("RESEND_API_KEY", "re_test");
  vi.stubEnv("LETTERDESK_FROM", "app@example.org");
  const credentials = {
    email: randomUUID() + "@example.org",
    password: randomUUID(),
    name: "Owner",
  };

  const fetchMail = vi.fn<
    (url: unknown, options: RequestInit) => Promise<Response>
  >(async (_url: unknown, _options: RequestInit) =>
    Response.json({ id: randomUUID() }),
  );

  vi.stubGlobal("fetch", fetchMail);
  expect(
    (await request("sign-up/email", credentials, "https://other.example.org"))
      .status,
  ).toBe(403);

  expect((await request("sign-up/email", credentials)).status).toBe(200);
  expect(fetchMail).toHaveBeenCalledTimes(1);
  const mail = z
    .object({ html: z.string(), to: z.unknown() })
    .parse(JSON.parse(z.string().parse(fetchMail.mock.calls[0][1].body)));

  expect(mail.to).toContain(credentials.email);
  const token = mail.html.match(/#verify=([^"]+)/)?.[1];
  expect.assert(token);
  expect((await request("sign-in/email", credentials)).status).toBe(403);
  expect(await confirmAddress(token)).toBe(true);
  const response = await request("sign-in/email", credentials);
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((v) => v.split(";")[0])
    .join("; ");

  headers.mockReturnValue(new Headers({ cookie }));
  expect(await identity()).toBeNull();
  expect(await onboard({ mode: "create", name: "Support" })).toBe(true);
  expect(await identity()).toMatchObject({ owner: true, workspace: "Support" });
  const who = await identity();
  await connectApp(origin, cookie, who!.userId, who!.tenant);
  const { issue, revoke } = await import("@/actions/settings/access");

  const { apiKeys } = await import("@letterdesk/database/schema");
  const { scoped } = await import("@/lib/db");
  const { authenticate } = await import("@/lib/api/access");
  const data = new FormData();
  data.set("name", "Test app");
  data.set("scope", "threads:read");
  const secret = await issue(data);
  const req = new Request(origin, {
    headers: { authorization: "Bearer " + secret },
  });

  expect(await authenticate(req)).toMatchObject({ tenant: who!.tenant });
  const [key] = await scoped(who!.tenant, (tx) => tx.select().from(apiKeys));
  await revoke("key", key.id);
  expect(await authenticate(req)).toBeNull();
  const { POST: rpc } = await import("@/app/api/rpc/[[...rest]]/route");
  const { createLetterdeskClient } = await import("@letterdesk/api-client");
  const client = createLetterdeskClient({
    origin,
    fetch: async (input, init) => {
      const request = new Request(input, init);
      request.headers.set("origin", origin);

      return rpc(request);
    },
  });

  expect((await client.threads.list({})).items).toEqual([]);
  await connectApp(origin, cookie, who!.userId, who!.tenant, true);
  const { roster } = await import("@/lib/workspace/teams");
  const invite = {
    kind: "invite" as const,
    team: who!.team,
    email: "member@example.org",
  };

  fetchMail.mockRejectedValueOnce(Error("offline"));
  await expect(changeTeam(invite)).rejects.toThrow(
    "Invitation delivery failed",
  );

  expect((await roster(who!.tenant, true)).invites).toHaveLength(0);
  expect(await changeTeam(invite)).toBe(true);
  expect((await roster(who!.tenant, true)).invites).toHaveLength(1);
  const logout = await POST(
    new Request(origin + "/api/auth/sign-out", {
      method: "POST",
      headers: { cookie, origin, "content-type": "application/json" },
      body: "{}",
    }),
  );

  expect(logout.ok).toBe(true);
  expect(await identity()).toBeNull();
  const expired = await rpc(
    new Request(origin + "/api/rpc/inbox", {
      method: "POST",
      headers: { origin },
    }),
  );

  expect(expired.status).toBe(401);
  const redirect = { digest: expect.stringContaining(";/login;") };
  await expect(changeTeam(invite)).rejects.toMatchObject(redirect);
  await expect(
    onboard({ mode: "create", name: "Support" }),
  ).rejects.toMatchObject(redirect);
});

test("auth endpoints reject unlisted flows and invalid signup names before sending mail", async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  expect((await request("delete-user", {})).status).toBe(404);
  expect(
    (await request("sign-up/email", { name: " ", email: "test@example.org" }))
      .status,
  ).toBe(400);

  expect(await confirmAddress("")).toBe(false);
});
