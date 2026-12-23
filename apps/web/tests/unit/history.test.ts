import { readMigrationFiles } from "drizzle-orm/migrator";
import { expect, test } from "vitest";

import {
  pendingMigrations,
  migrationsFolder,
} from "@letterdesk/database/history";

test("a missing migration blocks publication until applied", () => {
  const files = readMigrationFiles({ migrationsFolder });
  const rows = files.map((m) => ({
    created_at: String(m.folderMillis),
    hash: m.hash,
  }));

  expect(pendingMigrations(rows.slice(0, -1))).toBe(1);
  expect(pendingMigrations(rows)).toBe(0);
  expect(() => pendingMigrations(rows.slice(1))).toThrow(/diverges/);
  expect(() => pendingMigrations([...rows, rows[0]])).toThrow(/diverges/);
  expect(() => pendingMigrations([{ ...rows[0], hash: "edited" }])).toThrow(
    /diverges/,
  );

  expect(() => pendingMigrations([], files.reverse())).toThrow(/increase/);
});
