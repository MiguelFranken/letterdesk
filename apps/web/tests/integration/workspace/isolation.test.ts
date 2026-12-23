import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { test, assert, expect } from "vitest";

import { db, scoped } from "@/lib/db";
import {
  messages,
  notes,
  settlements,
  channels,
} from "@letterdesk/database/schema";

import { createTenant } from "../support/fixtures";

test("runtime role isolates tenant rows and transaction scopes", async () => {
  const tenant = await createTenant();
  const other = randomUUID();
  const runtime = db();
  for (const table of [messages, notes, settlements, channels]) {
    assert.strictEqual(
      (await runtime.select({ tenant: table.tenantId }).from(table)).length,
      0,
    );

    assert.strictEqual(
      (
        await scoped(other, (tx) =>
          tx.select({ tenant: table.tenantId }).from(table),
        )
      ).length,
      0,
    );
  }

  const thread = randomUUID();
  await expect(
    scoped(other, (tx) =>
      tx
        .insert(notes)
        .values({ tenantId: tenant, thread, body: "test", author: "test" }),
    ),
  ).rejects.toMatchObject({ cause: { code: "42501" } });

  await expect(
    scoped(tenant, async (tx) => {
      await tx
        .insert(notes)
        .values({ tenantId: tenant, thread, body: "test", author: "test" });

      assert.strictEqual(
        (
          await tx
            .select()
            .from(notes)
            .where(sql`thread=${thread}`)
        ).length,
        1,
      );

      throw Error("rollback fixture");
    }),
  ).rejects.toThrow("rollback fixture");

  assert.strictEqual(
    (await runtime.select({ id: notes.id }).from(notes)).length,
    0,
  );
});
