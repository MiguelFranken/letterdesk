import { attachDatabasePool } from "@vercel/functions";
import { DrizzleQueryError, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PoolClient } from "pg";
import { z } from "zod";

import { auditSession } from "./audit-context";

type OnConnect = Parameters<Pool["connect"]>[0];

class RuntimePool extends Pool {
  // Retry only acquisition. Replaying a query or transaction could duplicate writes.
  private async acquire() {
    try {
      return await super.connect();
    } catch (error) {
      if (
        this.ending ||
        !(error instanceof Error) ||
        error.message !== "Connection terminated due to connection timeout"
      ) {
        throw error;
      }

      return super.connect();
    }
  }

  // pg.query uses callbacks while Drizzle transactions await a client.
  override connect(): Promise<PoolClient>;
  override connect(callback: OnConnect): void;
  override connect(callback?: OnConnect) {
    if (!callback) {
      return this.acquire();
    }

    void this.acquireForQuery(callback);
  }

  private async acquireForQuery(callback: OnConnect) {
    let client: PoolClient;
    try {
      client = await this.acquire();
    } catch (error) {
      const failure =
        error instanceof Error ? error : Error("Connection failed");

      callback(failure, undefined, () => undefined);

      return;
    }

    callback(undefined, client, (reason?: Error | boolean) =>
      client.release(reason),
    );
  }
}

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

    pool = new RuntimePool({
      connectionString: url.href,
      max: 4,
      idleTimeoutMillis: 5000,
      connectionTimeoutMillis: 10_000,
    });

    attachDatabasePool(pool);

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

export class WorkspaceUnavailable extends Error {
  override name = "WorkspaceUnavailable";
}

export function transaction<T>(
  tenant: string,
  run: (tx: Transaction) => Promise<T>,
  mode: "default" | "snapshot" = "default",
) {
  const id = z.uuid().parse(tenant);

  return db()
    .transaction(
      async (tx) => {
        // Take the lock before the fence query so READ COMMITTED observes
        // any erasure committed while we waited. Purges take it exclusively.
        await tx.execute(sql`
          select set_config('app.tenant_id', ${id}, true),
                 set_config('app.audit_session', ${auditSession.getStore() ?? ""}, true),
                 pg_advisory_xact_lock_shared(hashtextextended(${id}::uuid::text, 374))
        `);

        const { rows } = await tx.execute<{ fenced: boolean }>(
          sql`select public.erasure_fenced(${id}::uuid) as fenced`,
        );

        if (rows[0].fenced) {
          throw new WorkspaceUnavailable("Workspace unavailable");
        }

        return run(tx);
      },
      mode === "snapshot"
        ? { isolationLevel: "repeatable read", accessMode: "read only" }
        : undefined,
    )
    .catch((error: unknown) => {
      // Drizzle includes all bound parameters in its exception message.
      if (error instanceof DrizzleQueryError) {
        const code =
          error.cause && "code" in error.cause ? error.cause.code : undefined;

        const cause =
          typeof code === "string" && /^[A-Z0-9]{5}$/.test(code)
            ? { code }
            : undefined;

        throw Error("Workspace query failed", { cause });
      }

      throw error;
    });
}
