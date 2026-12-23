import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { z } from "zod";

import { checkHistory, migrationsFolder } from "../src/history";
import { verifyGrants, verifyProjection } from "../src/verify";

const project = "winter-water-55783147";
const parent = "br-jolly-lab-bhlj2kfs";
const database = "letterdesk_preview";
const lifetime = 24 * 60 * 60 * 1000;

const preview = z.object({
  id: z.string().regex(/^br-/),
  name: z.string(),
  project_id: z.literal(project),
  // Schema-only branches can be detached roots after the copy completes.
  parent_id: z.literal(parent).nullish(),
  created_at: z.string(),
  init_source: z.literal("parent-schema"),
  default: z.literal(false),
  expires_at: z.string(),
});

function neon(...args: Array<string>) {
  // The CLI response can contain passwords, even for branch creation.
  try {
    return execFileSync(
      "neon",
      [...args, "--project-id", project, "-o", "json"],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "pipe"],
      },
    ).trim();
  } catch {
    throw Error(
      "Neon " + args[0] + " failed. Check CLI login and branch state.",
    );
  }
}

async function prepare(id: string) {
  // A schema-only copy has tables but no migration ledger rows. Replay the
  // checked-in journal in an empty database without touching the parent.
  neon(
    "databases",
    "create",
    "--branch",
    id,
    "--name",
    database,
    "--owner-name",
    "letterdesk_owner",
  );

  const connectionString = neon(
    "connection-string",
    id,
    "--role-name",
    "letterdesk_owner",
    "--database-name",
    database,
    "--ssl",
    "verify-full",
  );

  const client = new Client({
    connectionString,
    connectionTimeoutMillis: 15_000,
  });

  await client.connect();
  try {
    const { rows } = await client.query<{ matches: boolean }>(
      "select current_setting('neon.branch_id', true) = $1 and current_database() = $2 as matches",
      [id, database],
    );

    if (!rows[0]?.matches) {
      throw Error("Unexpected preview database");
    }

    await migrate(drizzle(client), { migrationsFolder });
    if (await checkHistory(client)) {
      throw Error("Incomplete preview ledger");
    }

    await client.query(
      await readFile(new URL("./runtime.sql", import.meta.url), "utf8"),
    );

    await verifyGrants(client);
    await verifyProjection(client);
  } finally {
    await client.end();
  }
}

function validateExpiry(branch: z.infer<typeof preview>) {
  const created = Date.parse(branch.created_at);
  const expires = Date.parse(branch.expires_at);
  if (!(
    expires > Date.now() &&
    expires <= created + lifetime &&
    expires <= Date.now() + lifetime
  )) {
    throw Error("Invalid Neon preview expiry");
  }
}

async function main() {
  const [, , number, action] = process.argv;
  if (
    !number ||
    !/^[1-9]\d*$/.test(number) ||
    (action && action !== "--close")
  ) {
    throw Error("Use pnpm db:preview <PR number> [--close]");
  }

  const name = "preview-pr-" + number;
  const branches = z
    .array(z.looseObject({ name: z.string() }))
    .parse(JSON.parse(neon("branches", "list")));

  const match = branches.find((item) => item.name === name);
  if (match) {
    const branch = preview.parse(match);
    if (branch.id === parent) {
      throw Error("Refusing to modify the parent branch");
    }

    if (action === "--close") {
      neon("branches", "delete", branch.id);
      console.log("Closed preview", branch.name);
    } else {
      validateExpiry(branch);
      console.log("Reusing preview", branch.name, "expires", branch.expires_at);
    }

    return;
  }

  if (action === "--close") {
    return;
  }

  // Set the TTL atomically, even if the CI runner dies before setup finishes.
  const expiry = new Date(Date.now() + lifetime);
  expiry.setUTCMilliseconds(0);

  const response = neon(
    "branches",
    "create",
    "--parent",
    parent,
    "--schema-only",
    "--name",
    name,
    "--expires-at",
    expiry.toISOString(),
  );

  const { branch } = z.object({ branch: preview }).parse(JSON.parse(response));
  if (branch.name !== name || branch.id === parent) {
    throw Error("Unexpected preview branch");
  }

  try {
    validateExpiry(branch);
    await prepare(branch.id);
    console.log(
      "Verified preview",
      name,
      branch.id,
      database,
      "expires",
      branch.expires_at,
    );
  } catch (error) {
    neon("branches", "delete", branch.id);
    throw error;
  }
}

main().catch((error: unknown) => {
  if (error instanceof Error && error.name === "ZodError") {
    console.error(
      "Unexpected Neon response fields",
      "Verify schema-only mode and expiration metadata",
    );
  } else {
    console.error(
      "Preview failed",
      error instanceof Error ? error.message.split("\n")[0] : "",
    );
  }

  process.exitCode = 1;
});
