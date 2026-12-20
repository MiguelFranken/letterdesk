import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, scoped } from "../lib/db";
import { messages, notes, settlements, connectors } from "../db/schema";

test(
  "runtime role isolates tenant rows and transaction scopes",
  { skip: !process.env.ISOLATION_TEST_TENANT },
  async () => {
    const tenant = process.env.ISOLATION_TEST_TENANT!;
    const other = randomUUID();
    const runtime = db();
    for (const table of [messages, notes, settlements, connectors]) {
      assert.equal(
        (await runtime.select({ tenant: table.tenantId }).from(table)).length,
        0,
      );
      assert.equal(
        (
          await scoped(other, (tx) =>
            tx.select({ tenant: table.tenantId }).from(table),
          )
        ).length,
        0,
      );
    }
    const thread = randomUUID();
    await assert.rejects(
      scoped(other, (tx) =>
        tx
          .insert(notes)
          .values({ tenantId: tenant, thread, body: "test", author: "test" }),
      ),
      (e) => (e as { cause?: { code?: string } }).cause?.code === "42501",
    );
    await assert.rejects(
      scoped(tenant, async (tx) => {
        await tx
          .insert(notes)
          .values({ tenantId: tenant, thread, body: "test", author: "test" });
        assert.equal(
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
      /rollback fixture/,
    );
    assert.equal(
      (await runtime.select({ id: notes.id }).from(notes)).length,
      0,
    );
    await runtime.$client.end();
  },
);
