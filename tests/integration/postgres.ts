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
    if (!port) throw Error("Expected loopback-only PostgreSQL");
    const target = "127.0.0.1:" + port + "/postgres";
    const postgres = {
      DATABASE_URL: "postgres://postgres:" + password + "@" + target,
      LETTERDESK_DATABASE_URL:
        "postgres://letterdesk_runtime:" + key() + "@" + target,
      CONNECTOR_KEY: key(),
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
        if (attempt >= 60) throw error;
        await delay(400);
      }
    }
    const env = { ...process.env, ...postgres };
    for (let i = 0; i < 2; i++)
      await run(process.execPath, ["--import", "tsx", "db/migrate.ts"], {
        env,
      });
    await run(process.execPath, ["db/setup-runtime.mjs"], { env });
    project.provide("postgres", postgres);
    return stop;
  } catch (error) {
    await stop();
    throw error;
  }
}
