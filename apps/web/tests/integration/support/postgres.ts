import { rejects } from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

import type { TestProject } from "vitest/node";

const run = promisify(execFile);
const key = () => randomBytes(32).toString("hex");
declare module "vitest" {
  interface ProvidedContext {
    postgres: Record<string, string>;
  }
}

// A fresh cluster per run also isolates database roles and concurrent checkouts.
export default async function setup(project: TestProject) {
  const password = key();
  const { stdout } = await run(
    "docker",
    [
      "run",
      "--rm",
      "-d",
      "-p",
      "127.0.0.1::5432",
      "-e",
      "POSTGRES_PASSWORD",
      "postgres:17-alpine",
    ],
    { env: { ...process.env, POSTGRES_PASSWORD: password } },
  );

  const id = stdout.trim();
  const stop = async () => {
    await run("docker", ["rm", "-f", id]);
  };

  try {
    const mapping = await run("docker", ["port", id, "5432/tcp"]);
    const port = /^127\.0\.0\.1:(\d+)$/.exec(mapping.stdout.trim())?.[1];
    if (!port) {
      throw Error("Expected loopback-only PostgreSQL");
    }

    const target = "127.0.0.1:" + port + "/postgres";
    const postgres = {
      DATABASE_URL: "postgres://postgres:" + password + "@" + target,
      LETTERDESK_DATABASE_URL:
        "postgres://letterdesk_runtime:" + key() + "@" + target,
      VAULT_KEY: key(),
    };

    for (let attempt = 0; ; attempt++) {
      try {
        await run("docker", [
          "exec",
          id,
          "pg_isready",
          "-h",
          "127.0.0.1",
          "-U",
          "postgres",
        ]);

        break;
      } catch (error) {
        if (attempt >= 60) {
          throw error;
        }

        await delay(400);
      }
    }

    const env = { ...process.env, ...postgres, VERCEL_ENV: "test" };
    const script = (name: string, ...args: Array<string>) =>
      run(
        process.execPath,
        ["--import", "tsx", "../../packages/database/scripts/" + name, ...args],
        { env },
      );

    const migrate = () => script("migrate.ts", "--verify");
    const verify = () => script("check-production.ts", "--verify");

    // Concurrent installs must serialize on the same ledger.
    await Promise.all([script("migrate.ts"), script("migrate.ts")]);
    await script("setup-runtime.mjs");
    await migrate();
    await rejects(
      script("migrate.ts", "--production"),
      /Unexpected production database/,
    );

    const execute = (statement: string) =>
      run("docker", [
        "exec",
        id,
        "psql",
        "-v",
        "ON_ERROR_STOP=1",
        "-U",
        "postgres",
        "-c",
        statement,
      ]);

    await execute("revoke select on decision_jobs from letterdesk_runtime");
    await rejects(migrate, /Missing or unsafe runtime grants/);
    await execute("grant select on decision_jobs to letterdesk_runtime");

    await execute(
      "grant truncate on security_audit_events to letterdesk_runtime",
    );

    await rejects(migrate, /Missing or unsafe runtime grants/);
    await execute(
      "revoke truncate on security_audit_events from letterdesk_runtime",
    );

    await execute(
      "grant execute on function public.erase_conversation to letterdesk_runtime",
    );

    await rejects(migrate, /Missing or unsafe runtime grants/);
    await execute(
      "revoke execute on function public.erase_conversation from letterdesk_runtime",
    );

    // Reproduce a missing inbox column even when the ledger looks current.
    const rename = (from: string, to: string) =>
      execute(`alter table workspace_messages rename column ${from} to ${to}`);

    await rename("auto_settlement", "missing_inbox_column");
    await rejects(migrate, /Migration failed/);
    await rejects(verify, /Production schema check failed/);
    await rename("missing_inbox_column", "auto_settlement");
    await verify();
    project.provide("postgres", postgres);

    return stop;
  } catch (error) {
    await stop();
    throw error;
  }
}
