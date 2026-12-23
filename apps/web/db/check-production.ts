import { setTimeout as delay } from "node:timers/promises";

import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";

import { checkHistory } from "./history";
import {
  messages,
  settlements,
  decisionPolicies,
  threadDecisions,
  decisionJobs,
  decisionHistory,
  draftRuns,
  draftSettings,
} from "./schema";

async function verify() {
  if (process.env.VERCEL_ENV !== "production") {
    return;
  }

  const url = new URL(process.env.LETTERDESK_DATABASE_URL ?? "");
  if (url.username !== "letterdesk_runtime") {
    throw Error("Expected runtime role");
  }

  if (url.hostname.endsWith(".neon.tech")) {
    url.searchParams.set("sslmode", "verify-full");
  }

  const client = new Client({
    connectionString: url.href,
    connectionTimeoutMillis: 10_000,
    query_timeout: 15_000,
  });

  await client.connect();
  try {
    // Vercel builds and GitHub checks start concurrently on pushes to main.
    const deadline = Date.now() + 10 * 60_000;
    while (await checkHistory(client)) {
      if (Date.now() >= deadline) {
        throw Error("Production migrations still pending");
      }

      console.log("Waiting for the main migration job");
      await delay(2000);
    }

    // Resolve the inbox projection and permissions without retrieving mail.
    await drizzle(client)
      .select()
      .from(messages)
      .leftJoin(settlements, eq(messages.thread, settlements.thread))
      // Project every column in one round trip. No rows are materialized.
      .leftJoin(decisionPolicies, sql`false`)
      .leftJoin(threadDecisions, sql`false`)
      .leftJoin(decisionJobs, sql`false`)
      .leftJoin(decisionHistory, sql`false`)
      .leftJoin(draftRuns, sql`false`)
      .leftJoin(draftSettings, sql`false`)
      .limit(0);

    console.log("Production migration history and inbox projection verified");
  } finally {
    await client.end();
  }
}

verify().catch((error: unknown) => {
  console.error(
    "Production schema check failed",
    error instanceof Error ? error.message.split("\n")[0] : "",
  );

  process.exitCode = 1;
});
