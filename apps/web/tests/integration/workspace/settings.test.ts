import { randomUUID } from "node:crypto";

import { createRouterClient } from "@orpc/server";
import { expect, test, vi } from "vitest";

import { router } from "@/lib/api/router";
import { settingsRouter } from "@/lib/api/settings";
import { saveChannel } from "@/lib/channels/resend";
import { scoped } from "@/lib/db";
import { inboxSnapshot } from "@/lib/inbox/snapshot";
import { pages } from "@/lib/settings/pages";
import { apiKeys, inboxVersions, teams } from "@letterdesk/database/schema";

import { addMember, createTenant } from "../support/fixtures";

async function workspace(owner: boolean) {
  const tenant = await createTenant();
  const team = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Team" }),
  );

  const member = await addMember(tenant, team, randomUUID(), owner);
  const who = {
    ...member,
    name: "Test",
    email: "test@example.org",
    workspace: "Studio",
  };

  return {
    who,
    settings: createRouterClient(settingsRouter, { context: { who } }),
  };
}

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

  await expect(other.settings.memory(who.team)).rejects.toThrow("Forbidden");
  expect(await settings.memory(who.team)).toBeNull();
});
