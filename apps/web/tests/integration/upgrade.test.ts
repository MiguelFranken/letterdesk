import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

import { readMigrationFiles } from "drizzle-orm/migrator";
import { Client } from "pg";
import { expect, inject, test } from "vitest";

import { migrationsFolder } from "@letterdesk/database/history";

test("upgrade preserves draft settings and history across the rolling deployment", async () => {
  const url = new URL(inject("postgres").DATABASE_URL);
  const admin = new Client({ connectionString: url.href });
  await admin.connect();
  try {
    await admin.query("create database drafting_upgrade");
  } finally {
    await admin.end();
  }

  url.pathname = "/drafting_upgrade";
  const client = new Client({ connectionString: url.href });
  await client.connect();
  const migrations = readMigrationFiles({ migrationsFolder });

  async function apply(from: number, until: number) {
    for (const migration of migrations.slice(from, until)) {
      for (const statement of migration.sql) {
        await client.query(statement);
      }
    }
  }

  try {
    await apply(0, 14);
    const tenant = randomUUID();
    await client.query("insert into tenants (id, name) values ($1, 'Test')", [
      tenant,
    ]);

    await client.query(
      "insert into teams (tenant_id, name) values ($1, 'Support')",
      [tenant],
    );

    await client.query(`
      update automations set enabled = false, instructions = 'Use plain language';
      grant select, insert, update on automations, automation_runs to letterdesk_runtime;
    `);

    const insertRun = `
      insert into automation_runs (tenant_id, team_id, rule, version, source, thread)
      select tenant_id, team_id, id, version, gen_random_uuid(), gen_random_uuid()
      from automations where true on conflict do nothing
    `;

    await client.query(insertRun);
    await apply(14, 16);

    await client.query("set role letterdesk_runtime");
    expect((await client.query("select * from automations")).rows).toEqual([]);
    await client.query("select set_config('app.tenant_id', $1, false)", [
      tenant,
    ]);

    await client.query(insertRun);
    await client.query("select * from decision_jobs limit 0");
    const settings = await client.query(
      "select enabled, instructions from draft_settings",
    );

    expect(settings.rows).toEqual([
      { enabled: false, instructions: "Use plain language" },
    ]);

    await client.query("reset role");
    await client.query(
      await readFile(
        "../../packages/database/scripts/finish-drafting.sql",
        "utf8",
      ),
    );

    const history = await client.query(`
      select r.id from draft_runs r join draft_settings s on s.id = r.settings_id
    `);

    expect(history.rows).toHaveLength(2);

    const config = {
      team: "automatic",
      routes: [{ id: tenant }],
      priority: "suggest",
      tags: [{ name: "Cards", team: tenant }, { name: "Bookings" }],
    };

    await client.query(
      "insert into decision_policies (tenant_id, config) values ($1, $2)",
      [tenant, config],
    );

    await client.query(
      "insert into thread_decisions (tenant_id, thread, data) values ($1, gen_random_uuid(), $2)",
      [tenant, { team: { value: tenant }, priority: { value: "high" } }],
    );

    const cleanup = await readFile(
      "../../packages/database/scripts/finish-routing.sql",
      "utf8",
    );

    await client.query(cleanup);
    await client.query(cleanup);
    const policies = await client.query("select config from decision_policies");
    expect(policies.rows[0].config).toEqual({
      priority: "suggest",
      tags: [{ name: "Cards" }, { name: "Bookings" }],
    });

    const decisions = await client.query("select data from thread_decisions");
    expect(decisions.rows[0].data).toEqual({ priority: { value: "high" } });
  } finally {
    await client.end();
  }
});
