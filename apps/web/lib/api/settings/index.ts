import { ORPCError, os } from "@orpc/server";
import type { RouterClient } from "@orpc/server";
import { z } from "zod";

import { scoped } from "@/lib/db";
import { policyFor } from "@/lib/decisions/store";
import { list } from "@/lib/mcp/store";
import { loadTeamMemory } from "@/lib/settings/memory";
import { pages } from "@/lib/settings/pages";
import type { Section } from "@/lib/settings/pages";
import type { requireIdentity } from "@/lib/workspace/session";
import { roster, teamGroups } from "@/lib/workspace/teams";
import { agentProfiles } from "@letterdesk/database/schema";

import { channelSettings } from "./channels";
import { developerAccess } from "./developer";
import { draftingSettings } from "./drafting";
import { eraseInput, eraseWorkspace, privacySettings } from "./privacy";
import { ownerSettings, securityHistory } from "./security";

type Member = Awaited<ReturnType<typeof requireIdentity>>;
const session = os.$context<{ who: Member }>();

async function loadSection(who: Member, section: Section) {
  const page = pages.find((item) => item.id === section);
  if (!page) {
    throw new ORPCError("FORBIDDEN");
  }

  return "private" in page
    ? ownerSettings(who, () => readSection(who, section))
    : readSection(who, section);
}

async function readSection(who: Member, section: Section) {
  const { tenant, team, owner } = who;
  switch (section) {
    case "security":
      return { section, data: await securityHistory(who) } as const;
    case "privacy":
      return { section, data: await privacySettings(who) } as const;
    case "teams":
      return { section, data: await roster(tenant, owner) } as const;
    case "developer":
      return { section, data: await developerAccess(who) } as const;
    case "channels":
      return { section, data: await channelSettings(who) } as const;
    case "account":
      return {
        section,
        data: { email: who.email, workspace: who.workspace, owner },
      } as const;
    case "connectors":
      return { section, data: await list(who, true) } as const;
    case "drafting":
      return { section, data: await draftingSettings(who) } as const;
    case "decisions":
      return { section, data: await scoped(tenant, policyFor) } as const;
    case "memory":
      return {
        section,
        data: { groups: await teamGroups(tenant), initial: team },
      } as const;
    case "agent": {
      const [groups, profiles] = await Promise.all([
        teamGroups(tenant),
        scoped(tenant, (tx) => tx.select().from(agentProfiles)),
      ]);

      return { section, data: { groups, profiles, initial: team } } as const;
    }
  }
}

// Only mount on the browser session transport. API keys and MCP grants never
// confer permission to read administrative settings.
export const settingsRouter = {
  section: session
    .input(z.enum(pages.map((page) => page.id)))
    .handler(async ({ context: { who }, input }) => ({
      owner: who.owner,
      scope: who.tenant + ":" + who.userId,
      panel: await loadSection(who, input),
    })),
  history: session
    .input(z.string().min(1).max(512))
    .handler(({ context: { who }, input }) =>
      ownerSettings(who, () => securityHistory(who, input)),
    ),
  eraseWorkspace: session
    .input(eraseInput)
    .handler(({ context: { who }, input }) => eraseWorkspace(who, input)),
  memory: session.input(z.uuid()).handler(({ context: { who }, input }) =>
    ownerSettings(who, async () => {
      const memory = await loadTeamMemory(who.tenant, input);

      return memory && { text: memory.text, revision: memory.revision };
    }),
  ),
};

export type SettingsClient = RouterClient<typeof settingsRouter>;
export type Panel = Awaited<ReturnType<typeof loadSection>>;
