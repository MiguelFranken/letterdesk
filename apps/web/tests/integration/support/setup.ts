import { afterAll, inject } from "vitest";

import { db } from "@/lib/db";

const postgres = inject("postgres");
for (const url of [postgres.DATABASE_URL, postgres.LETTERDESK_DATABASE_URL]) {
  if (new URL(url).hostname !== "127.0.0.1") {
    throw Error("Integration tests require local PostgreSQL");
  }
}

Object.assign(process.env, postgres);
afterAll(async () => {
  await db().$client.end();
});
