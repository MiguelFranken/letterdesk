import { desc } from "drizzle-orm";

import { scoped } from "@/lib/db";
import { list } from "@/lib/mcp/store";
import type { requireIdentity } from "@/lib/workspace/session";
import { teamGroups } from "@/lib/workspace/teams";
import { draftSettings, draftRuns } from "@letterdesk/database/schema";

export async function draftingSettings(
  who: Awaited<ReturnType<typeof requireIdentity>>,
) {
  const [groups, servers, drafts] = await Promise.all([
    teamGroups(who.tenant),
    list(who),
    scoped(who.tenant, async (tx) => ({
      configs: await tx.select().from(draftSettings),
      history: await tx
        .select({
          settingsId: draftRuns.settingsId,
          status: draftRuns.status,
          started: draftRuns.started,
          finished: draftRuns.finished,
        })
        .from(draftRuns)
        .orderBy(desc(draftRuns.started))
        .limit(100),
    })),
  ]);

  return {
    groups,
    initial: who.team,
    configs: drafts.configs,
    history: drafts.history.map((run) => ({
      ...run,
      started: run.started.toISOString(),
      finished: run.finished?.toISOString() ?? null,
    })),
    servers: servers.map((server) => ({
      id: server.id,
      name: server.name,
      reads: server.tools.filter(
        (tool) => tool.mode === "allow" && tool.readOnly,
      ).length,
    })),
  };
}
