import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";

let pool: Pool | undefined;

export function db() {
  if (!pool) {
    const url = new URL(
      z.string().url().parse(process.env.LETTERDESK_DATABASE_URL),
    );

    if (url.username !== "letterdesk_runtime") {
      throw Error("Restricted database role required");
    }

    if (url.hostname.endsWith(".neon.tech")) {
      url.searchParams.set("sslmode", "verify-full");
    }

    pool = new Pool({
      connectionString: url.href,
      max: 4,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 10_000,
    });

    // pg already evicts disconnected idle clients. Without an error listener
    // their background errors terminate the worker, including unrelated requests.
    pool.on("error", (error) => {
      const code = "code" in error ? error.code : undefined;
      console.warn("Idle PostgreSQL connection dropped", {
        code:
          typeof code === "string" && /^[A-Z0-9]{5}$/.test(code)
            ? code
            : "unknown",
      });
    });
  }

  return drizzle(pool);
}

export type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

export function scoped<T>(
  tenant: string,
  run: (tx: Transaction) => Promise<T>,
  mode: "default" | "snapshot" = "default",
) {
  const id = z.uuid().parse(tenant);

  return db().transaction(
    async (tx) => {
      await tx.execute(sql`select set_config('app.tenant_id',${id},true)`);

      return run(tx);
    },
    mode === "snapshot"
      ? { isolationLevel: "repeatable read", accessMode: "read only" }
      : undefined,
  );
}
