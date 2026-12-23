import { and, eq } from "drizzle-orm";

import {
  draftSettings,
  draftRuns,
  membership,
} from "@letterdesk/database/schema";

import type { Transaction } from "../db";

export async function runningDraft(tx: Transaction, id: string) {
  const [row] = await tx
    .select({
      settings: draftSettings,
      run: draftRuns,
      userId: membership.userId,
    })
    .from(draftRuns)
    .innerJoin(
      draftSettings,
      and(
        eq(draftSettings.id, draftRuns.settingsId),
        eq(draftSettings.version, draftRuns.version),
        eq(draftSettings.teamId, draftRuns.teamId),
      ),
    )
    .innerJoin(
      membership,
      and(
        eq(membership.tenantId, draftRuns.tenantId),
        eq(membership.owner, true),
      ),
    )
    .where(
      and(
        eq(draftRuns.id, id),
        eq(draftRuns.status, "running"),
        eq(draftSettings.enabled, true),
      ),
    )
    .orderBy(membership.userId)
    .limit(1)
    .for("share");

  return row;
}

export async function checkDraftAccess(
  tx: Transaction,
  scope: { run: string; userId: string; team: string; thread: string },
) {
  const row = await runningDraft(tx, scope.run);
  if (
    !row ||
    row.userId !== scope.userId ||
    row.settings.teamId !== scope.team ||
    row.run.thread !== scope.thread
  ) {
    throw Error("Inactive draft run");
  }

  return row.settings;
}
