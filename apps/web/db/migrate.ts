import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { z } from "zod";

import { checkHistory } from "./history";

async function main() {
  const connectionString = z
    .url({ protocol: /^postgres(ql)?$/ })
    .parse(process.env.DATABASE_URL);

  const url = new URL(connectionString);
  if (url.hostname.endsWith(".neon.tech")) {
    if (url.hostname.split(".")[0].endsWith("-pooler")) {
      throw Error("Use a direct Neon connection for migrations");
    }

    url.searchParams.set("sslmode", "verify-full");
  }

  const client = new Client({ connectionString: url.href });
  await client.connect();
  try {
    await client.query(
      "select pg_advisory_lock(hashtext('letterdesk:migrations'))",
    );

    const {
      rows: [{ existing }],
    } = await client.query<{ existing: string | null }>(
      "select to_regclass('drizzle.__drizzle_migrations') as existing",
    );

    if (existing) {
      await checkHistory(client);
    }

    if (process.argv.includes("--rolling")) {
      await client.query("set letterdesk.rolling = 'on'");
    }

    await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
    if (await checkHistory(client)) {
      throw Error("Incomplete migration history");
    }

    console.log("Migrations complete");
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    "Migration failed",
    error instanceof Error ? error.message.split("\n")[0] : "",
  );

  process.exitCode = 1;
});
