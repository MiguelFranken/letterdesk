import { randomUUID } from "node:crypto";

import { createRouterClient } from "@orpc/server";
import { eq } from "drizzle-orm";
import { expect, test, vi } from "vitest";

import { router } from "@/lib/api/router";
import { settingsRouter } from "@/lib/api/settings";
import { saveChannel } from "@/lib/channels/resend";
import { db, scoped } from "@/lib/db";
import { inboxSnapshot } from "@/lib/inbox/snapshot";
import { pages } from "@/lib/settings/pages";
import { bindSession } from "@/lib/workspace/audit";
import {
  apiKeys,
  inboxVersions,
  session,
  teams,
} from "@letterdesk/database/schema";

import { addMember, createTenant } from "../support/fixtures";

const start = vi.hoisted(() => vi.fn<() => Promise<void>>());
vi.mock("workflow/api", () => ({ start }));

async function workspace(owner: boolean) {
  const tenant = await createTenant();
  const team = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Team" }),
  );

  const member = await addMember(tenant, team, randomUUID(), owner);
  const [login] = await db()
    .insert(session)
    .values({
      id: randomUUID(),
      userId: member.userId,
      token: randomUUID(),
      expiresAt: new Date(Date.now() + 60_000),
    })
    .returning();

  const who = {
    ...member,
    name: "Test",
    email: "test@example.org",
    workspace: "Studio",
  };

  bindSession(who, login.token);

  return {
    who,
    login,
    settings: createRouterClient(settingsRouter, { context: { who } }),
  };
}

test("workspace deletion requires rollout, ownership, explicit confirmation and a fresh session", async () => {
  const { who, settings, login } = await workspace(true);
  const member = await workspace(false);
  const command = {
    scope: who.tenant + ":" + who.userId,
    confirmation: "DELETE",
  };

  vi.stubEnv("LETTERDESK_ERASURE_ENABLED", "false");
  await expect(settings.eraseWorkspace(command)).rejects.toMatchObject({
    code: "NOT_FOUND",
  });

  vi.stubEnv("LETTERDESK_ERASURE_ENABLED", "true");
  await expect(member.settings.eraseWorkspace(command)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });

  for (const invalid of [
    { ...command, scope: member.who.tenant + ":" + member.who.userId },
    { ...command, confirmation: "" },
  ]) {
    await expect(settings.eraseWorkspace(invalid)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  }

  const fresh = await settings.section("privacy");
  expect(fresh.panel.data).toMatchObject({ fresh: true, available: true });

  await db()
    .update(session)
    .set({ createdAt: new Date(Date.now() - 301_000) })
    .where(eq(session.id, login.id));

  const stale = await settings.section("privacy");
  expect(stale.panel.data).toMatchObject({ fresh: false, available: true });
  await expect(settings.eraseWorkspace(command)).rejects.toMatchObject({
    code: "PRECONDITION_FAILED",
  });

  expect(start).not.toHaveBeenCalled();
  const { panel } = await settings.section("security");
  expect.assert(panel.section === "security");
  expect(panel.data.entries.slice(0, 3).map((entry) => entry.reason)).toEqual([
    "reauth_required",
    "confirmation_required",
    "confirmation_required",
  ]);
});

test("a confirmed deletion fences Settings before returning a request receipt", async () => {
  vi.stubEnv("LETTERDESK_ERASURE_ENABLED", "true");
  const { settings, who } = await workspace(true);
  const { scope } = await settings.section("privacy");
  const receipt = await settings.eraseWorkspace({
    scope,
    confirmation: "DELETE",
  });

  expect(receipt.queued).toBe(true);
  expect(start).toHaveBeenCalledWith(expect.any(Function), [
    who.tenant,
    receipt.id,
  ]);

  await expect(settings.section("security")).rejects.toThrow(
    "Workspace unavailable",
  );
});

test("security history preserves the cursor across new events and rechecks access", async () => {
  const { who, settings, login } = await workspace(true);
  const member = await workspace(false);
  const keys = Array.from({ length: 51 }, () => ({
    tenantId: who.tenant,
    userId: who.userId,
    teamId: who.team,
    hash: randomUUID(),
    expires: new Date(Date.now() + 60_000),
    scopes: ["threads:read"],
    name: "Synthetic key",
  }));

  await scoped(who.tenant, (tx) => tx.insert(apiKeys).values(keys));

  const { panel } = await settings.section("security");
  expect.assert(panel.section === "security" && panel.data.next);
  const { entries, next } = panel.data;
  expect(entries).toHaveLength(50);
  expect(entries[0].action).toBe("key.create");
  expect(JSON.stringify(entries)).not.toContain(login.token);
  expect(JSON.stringify(entries)).not.toContain("Synthetic key");
  expect(JSON.stringify(entries)).not.toContain(who.userId);

  await scoped(who.tenant, (tx) =>
    tx.insert(apiKeys).values({ ...keys[0], hash: randomUUID() }),
  );

  const older = await settings.history(next);
  expect(older.next).toBeNull();
  expect(older.entries.map((entry) => entry.action)).toEqual([
    "key.create",
    "membership.add",
  ]);

  expect(
    new Set([...entries, ...older.entries].map((event) => event.id)).size,
  ).toBe(52);

  await expect(member.settings.history(next)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });

  await expect(settings.history("invalid")).rejects.toMatchObject({
    code: "BAD_REQUEST",
  });
});

test("erasure advances the cache version only in the affected workspace", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  const { who } = await workspace(true);
  const other = await workspace(true);
  const before = await inboxSnapshot(who);
  const unrelated = await inboxSnapshot(other.who);
  const version = randomUUID();
  await scoped(who.tenant, (tx) =>
    tx.insert(inboxVersions).values({
      tenantId: who.tenant,
      scope: "erasure",
      version,
      pending: false,
    }),
  );

  const after = await inboxSnapshot(who);
  expect(after.revision).not.toBe(before.revision);
  expect(after.erasureVersion).toBe(version);
  expect(await inboxSnapshot(other.who)).toEqual(unrelated);
});

test("workspace settings are session-only and isolated by tenant and role", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
  expect(router).not.toHaveProperty("settings");
  const { who, settings } = await workspace(true);
  const other = await workspace(true);
  const member = await workspace(false);

  await scoped(who.tenant, (tx) =>
    tx.insert(apiKeys).values({
      tenantId: who.tenant,
      userId: who.userId,
      teamId: who.team,
      hash: "private-key-hash",
      expires: new Date(Date.now() + 60_000),
      scopes: ["threads:read"],
      name: "Studio key",
    }),
  );

  const form = new FormData();
  form.set("enabled", "on");
  form.set("address", "studio@example.org");
  form.set("mode", "manual");
  form.set("apiKey", "re_privatecredentials");
  expect(await saveChannel(who.tenant, form)).toBe(true);

  for (const page of pages) {
    const { panel } = await settings.section(page.id);
    expect(panel.section).toBe(page.id);
  }

  for (const page of pages.filter((item) => "private" in item)) {
    await expect(member.settings.section(page.id)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  }

  const channels = JSON.stringify(await settings.section("channels"));
  expect(channels).toContain("studio@example.org");
  expect(channels).not.toContain("re_privatecredentials");
  const developer = JSON.stringify(await settings.section("developer"));
  expect(developer).toContain("Studio key");
  expect(developer).not.toContain("private-key-hash");
  expect(
    JSON.stringify(await other.settings.section("developer")),
  ).not.toContain("Studio key");

  expect(
    JSON.stringify(await other.settings.section("channels")),
  ).not.toContain("studio@example.org");

  await expect(member.settings.memory(who.team)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });

  await expect(other.settings.memory(who.team)).rejects.toMatchObject({
    code: "FORBIDDEN",
  });

  expect(await settings.memory(who.team)).toBeNull();
});
