import { and, eq, isNotNull } from "drizzle-orm";

import {
  decisionJobs,
  messages,
  settlements,
} from "@letterdesk/database/schema";

import { scoped } from "../db";
import type { Transaction } from "../db";
import { invalidate, lockPolicy } from "../decisions/store";
import { lockThread } from "../drafts/store";
import { receivedDigest } from "./received-digest";

export async function clearAssessment(tx: Transaction, thread: string) {
  await invalidate(tx, thread);
  await tx
    .update(messages)
    .set({ autoSettlement: null })
    .where(
      and(eq(messages.thread, thread), isNotNull(messages.autoSettlement)),
    );
}

export async function settle(
  tenant: string,
  thread: string,
  settled: boolean,
  digest: string,
  automatic?: { source: string; deadline: string },
) {
  return await scoped(tenant, async (tx) => {
    await lockPolicy(tx, tenant);
    await lockThread(tx, tenant, thread);
    const rows = await tx
      .select({ id: messages.id, state: messages.autoSettlement })
      .from(messages)
      .where(and(eq(messages.thread, thread), eq(messages.status, "received")))
      .for("update");

    if (!rows.length) {
      return false;
    }

    if (receivedDigest(rows.map((m) => m.id)) !== digest) {
      return false;
    }

    if (
      automatic &&
      !rows.some(
        (row) =>
          row.id === automatic.source && row.state === automatic.deadline,
      )
    ) {
      return false;
    }

    if (automatic) {
      await tx
        .update(decisionJobs)
        .set({ status: "done" })
        .where(
          and(
            eq(decisionJobs.source, automatic.source),
            eq(decisionJobs.status, "scheduled"),
          ),
        );
    }

    await clearAssessment(tx, thread);
    if (settled) {
      await tx
        .insert(settlements)
        .values({ tenantId: tenant, thread, receivedDigest: digest })
        .onConflictDoUpdate({
          target: [settlements.tenantId, settlements.thread],
          set: { receivedDigest: digest, settledAt: new Date() },
        });
    } else {
      await tx
        .delete(settlements)
        .where(
          and(
            eq(settlements.thread, thread),
            eq(settlements.receivedDigest, digest),
          ),
        );
    }

    return true;
  });
}
