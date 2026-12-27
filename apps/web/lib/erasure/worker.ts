import { sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "../database";
import type { Transaction } from "../database";
import { removeMemory } from "./memory";
import { revokeWorkspaceSubscriptions } from "./subscriptions";

const stages = z.enum(["subscriptions", "memory", "purge", "completed"]);
type Stage = Exclude<z.infer<typeof stages>, "completed">;
type Failure =
  | "queue_failed"
  | "subscription_failed"
  | "blob_failed"
  | "store_failed";

type Operation = "begin" | "inspect" | Stage | Failure;

async function transition(
  tx: Transaction,
  tenant: string,
  id: string,
  operation: Operation,
) {
  const { rows } = await tx.execute(sql`
    select public.advance_workspace_erasure(${tenant}, ${id}, ${operation}) as stage
  `);

  return stages.parse(rows[0]?.stage);
}

export async function advance(
  tenant: string,
  id: string,
  operation: Operation,
) {
  return db()
    .transaction((tx) => transition(tx, tenant, id, operation))
    .catch(() => {
      throw Error("Erasure checkpoint unavailable");
    });
}

export async function runErasure(tenant: string, id: string) {
  let failure: Failure = "store_failed";
  try {
    await advance(tenant, id, "begin");

    for (;;) {
      const completed = await db().transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.tenant_id', ${tenant}, true)`,
        );

        // Re-read under the exclusive lock. A retry or another worker may
        // already have completed the previous stage.
        const stage = await transition(tx, tenant, id, "inspect");
        if (stage === "completed") {
          return true;
        }

        if (stage === "subscriptions") {
          failure = "subscription_failed";
          await revokeWorkspaceSubscriptions(tenant, tx);
        } else if (stage === "memory") {
          failure = "blob_failed";
          await removeMemory(tenant);
        }

        failure = "store_failed";
        await transition(tx, tenant, id, stage);

        return stage === "purge";
      });

      if (completed) {
        return;
      }
    }
  } catch {
    await advance(tenant, id, failure);
    throw Error("Workspace erasure incomplete");
  }
}
