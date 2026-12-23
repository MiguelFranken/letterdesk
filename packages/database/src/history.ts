import { fileURLToPath } from "node:url";

import { readMigrationFiles } from "drizzle-orm/migrator";
import type { Client } from "pg";

export const migrationsFolder = fileURLToPath(
  new URL("../drizzle", import.meta.url),
);

export function pendingMigrations(
  applied: Array<{ created_at: string; hash: string }>,
  expected = readMigrationFiles({ migrationsFolder }),
) {
  for (const [i, migration] of expected.entries()) {
    if (i && migration.folderMillis <= expected[i - 1].folderMillis) {
      throw Error("Migration timestamps must increase");
    }
  }

  for (const [i, row] of applied.entries()) {
    if (
      expected[i]?.folderMillis !== Number(row.created_at) ||
      expected[i].hash !== row.hash
    ) {
      throw Error("Database migration history diverges at index " + i);
    }
  }

  return expected.length - applied.length;
}

export async function checkHistory(client: Client) {
  const { rows } = await client.query<{ created_at: string; hash: string }>(
    "select created_at, hash from drizzle.__drizzle_migrations order by created_at",
  );

  return pendingMigrations(rows);
}
