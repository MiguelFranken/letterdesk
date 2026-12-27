import { randomBytes, randomUUID } from "node:crypto";

import { expect, test, vi } from "vitest";

import {
  loginInstagram,
  disconnectInstagram,
  refreshInstagram,
} from "@/actions/settings/channels";
import { GET } from "@/app/api/instagram/callback/route";
import { callbackPath, loginCookie } from "@/lib/channels/instagram-login";

const session = vi.hoisted(() => ({
  owner: true,
  tenant: "bbbbbbbb-1111-4000-8000-111111111111",
  userId: "owner",
}));

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("@/lib/workspace/audit", () => ({
  asOwner: async (who: typeof session, run: () => Promise<void>) => {
    if (!who.owner) {
      throw Error("Forbidden");
    }

    return run();
  },
}));

vi.mock("@/lib/workspace/session", () => ({
  currentSession: () => ({ session: { id: "local-session" } }),
  identity: () => session,
  requireIdentity: () => session,
}));

vi.mock("next/headers", () => ({
  cookies: () => ({
    set: (name: string, value: string) => jar.set(name, value),
    get: (name: string) => ({ value: jar.get(name) }),
    delete: ({ name }: { name: string }) => jar.delete(name),
  }),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn<() => void>() }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw Error(url);
  },
}));

vi.mock("@/lib/channels/instagram", () => ({
  instagram: { readChannel: () => null },
  exchange: () => ({ accountId: "123" }),
  connect: () => true,
  disconnect: () => "disconnected",
}));

async function login() {
  vi.stubEnv("VAULT_KEY", randomBytes(32).toString("hex"));
  vi.stubEnv("BETTER_AUTH_URL", "https://example.org");
  vi.stubEnv("META_APP_ID", "123");
  vi.stubEnv("META_LOGIN_CONFIG_ID", "456");
  vi.stubEnv("META_APP_SECRET", randomUUID());
  vi.stubEnv("META_VERIFY_TOKEN", randomUUID());

  try {
    await loginInstagram();
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith("https://www.facebook.com/")
    ) {
      const url = new URL(error.message);
      const callback = new URL(callbackPath, "https://example.org");
      callback.searchParams.set("state", url.searchParams.get("state") ?? "");
      callback.searchParams.set("code", "private-code");

      return callback;
    }
  }

  throw Error("Missing redirect");
}

test("login consumes its cookie and never redirects with OAuth credentials", async () => {
  const url = await login();
  expect(jar.has(loginCookie)).toBe(true);
  const response = await GET(new Request(url));
  expect(response.status).toBe(303);
  expect(response.headers.get("location")).toBe("/inbox");
  expect(response.headers.get("set-cookie")).toContain("instagram.connected");
  expect(response.headers.get("set-cookie")).not.toContain("private-code");

  expect(jar.has(loginCookie)).toBe(false);
  const replay = await GET(new Request(url));
  expect(replay.headers.get("set-cookie")).toContain("instagram.failed");
  expect(await disconnectInstagram(randomUUID())).toBe("disconnected");
});

test("cancelled, tampered and expired callbacks fail closed", async () => {
  const url = await login();
  url.searchParams.set("error", "access_denied");
  expect((await GET(new Request(url))).headers.get("set-cookie")).toContain(
    "instagram.cancelled",
  );

  jar.set(loginCookie, "not-a-cookie");
  expect((await GET(new Request(url))).headers.get("set-cookie")).toContain(
    "instagram.failed",
  );

  const expired = await login();
  vi.spyOn(Date, "now").mockReturnValue(Date.now() + 601_000);
  expect((await GET(new Request(expired))).headers.get("set-cookie")).toContain(
    "instagram.failed",
  );
});

test("members cannot manage Instagram", async () => {
  session.owner = false;
  try {
    await expect(loginInstagram()).rejects.toThrow("Forbidden");
    await expect(refreshInstagram(randomUUID())).rejects.toThrow("Forbidden");
    await expect(disconnectInstagram(randomUUID())).rejects.toThrow(
      "Forbidden",
    );
  } finally {
    session.owner = true;
  }
});
