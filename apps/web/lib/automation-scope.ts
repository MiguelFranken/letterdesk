import { and, eq } from "drizzle-orm";
import { automations, runs, membership } from "@/db/schema";
import type { Transaction } from "./db";
export async function runningRule(tx: Transaction, id: string) {
  const [row] = await tx
    .select({ rule: automations, run: runs, userId: membership.userId })
    .from(runs)
    .innerJoin(
      automations,
      and(
        eq(automations.id, runs.rule),
        eq(automations.version, runs.version),
        eq(automations.teamId, runs.teamId),
      ),
    )
    .innerJoin(
      membership,
      and(eq(membership.tenantId, runs.tenantId), eq(membership.owner, true)),
    )
    .where(
      and(
        eq(runs.id, id),
        eq(runs.status, "running"),
        eq(automations.enabled, true),
      ),
    )
    .orderBy(membership.userId)
    .limit(1)
    .for("share");
  return row;
}
export async function checkedRule(
  tx: Transaction,
  scope: { run: string; userId: string; team: string; thread: string },
) {
  const row = await runningRule(tx, scope.run);
  if (
    !row ||
    row.userId !== scope.userId ||
    row.rule.teamId !== scope.team ||
    row.run.thread !== scope.thread
  )
    throw Error("Inactive automation");
  return row.rule;
}
