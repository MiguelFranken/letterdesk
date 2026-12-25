import { waitUntil } from "@vercel/functions";
import { sql } from "drizzle-orm";

import { transaction } from "./database";
import type { Transaction } from "./database";

export { db } from "./database";
export type { Transaction } from "./database";

export async function flushNotifications(tenant: string) {
  try {
    const { publishPending } = await import("./realtime/outbox");
    await publishPending(tenant);
  } catch {
    // Committed actions must never fail or get repeated due to Redis.
    try {
      const { start } = await import("workflow/api");
      const { retryNotifications } = await import("./realtime/retry");
      await start(retryNotifications, [tenant]);
    } catch {
      // The next authenticated socket also recovers pending notifications.
      console.warn("Inbox publication deferred until reconnect");
    }
  }
}

export async function scoped<T>(
  tenant: string,
  run: (tx: Transaction) => Promise<T>,
  mode: "default" | "snapshot" = "default",
) {
  if (mode === "snapshot" || !process.env.REDIS_URL) {
    return transaction(tenant, run, mode);
  }

  const { result, changed } = await transaction(tenant, async (tx) => {
    const result = await run(tx);
    const { rows } = await tx.execute<{ changed: boolean }>(
      sql`select current_setting('app.inbox_changed', true) = 'yes' as changed`,
    );

    return { result, changed: rows[0].changed };
  });

  if (changed) {
    waitUntil(flushNotifications(tenant));
  }

  return result;
}
