import { Client } from "pg";

import { checkHistory } from "../src/history";
import { assertProductionTarget, verifyProjection } from "../src/verify";

async function verify() {
  if (
    process.env.VERCEL_ENV !== "production" &&
    !process.argv.includes("--verify")
  ) {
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
    if (process.env.VERCEL_ENV === "production") {
      await assertProductionTarget(client);
    }

    const pending = await checkHistory(client);
    if (pending) {
      // Only a valid prefix can reach this branch. Promotion requires the
      // protected GitHub release job to verify the complete journal and grants.
      console.log("Schema update pending the production release check");

      return;
    }

    await verifyProjection(client);
    console.log("Runtime history and projection verified");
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
