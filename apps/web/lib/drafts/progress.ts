import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { draftRuns, draftSettings } from "@letterdesk/database/schema";

import type { Transaction } from "../db";

export type DraftProgress = {
  source: string;
  status: "queued" | "running" | "failed";
  started: number;
};

export async function draftProgress(
  tx: Transaction,
  team: string,
  threads: Array<string>,
): Promise<Array<DraftProgress>> {
  const rows = await tx
    .selectDistinctOn([draftRuns.thread], {
      source: sql<string>`coalesce(${draftRuns.target}, ${draftRuns.source})`,
      status: draftRuns.status,
      started: draftRuns.started,
    })
    .from(draftRuns)
    .innerJoin(
      draftSettings,
      and(
        eq(draftSettings.id, draftRuns.settingsId),
        eq(draftSettings.version, draftRuns.version),
        eq(draftSettings.enabled, true),
      ),
    )
    .where(and(eq(draftRuns.teamId, team), inArray(draftRuns.thread, threads)))
    .orderBy(draftRuns.thread, desc(draftRuns.started), desc(draftRuns.id));

  // Filter after selecting the newest attempt so a previous failure cannot
  // reappear when a completed suggestion is discarded.
  const visible: Array<DraftProgress> = [];
  for (const { source, status, started } of rows) {
    if (status === "queued" || status === "running" || status === "failed") {
      visible.push({ source, status, started: started.getTime() });
    }
  }

  return visible;
}
