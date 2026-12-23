import { readFile } from "node:fs/promises";

import { Client } from "pg";

const password = new URL(process.env.LETTERDESK_DATABASE_URL).password;
if (!/^[a-f0-9]{64}$/.test(password)) {
  throw Error("Expected generated runtime password");
}

const client = new Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const role = await client.query(
    "select rolbypassrls,rolsuper from pg_roles where rolname='letterdesk_runtime'",
  );

  if (!role.rowCount) {
    await client.query(
      "create role letterdesk_runtime login password '" + password + "'",
    );
  } else if (role.rows[0].rolbypassrls || role.rows[0].rolsuper) {
    throw Error("Unsafe role");
  }

  await client.query(
    await readFile(new URL("./runtime.sql", import.meta.url), "utf8"),
  );
} finally {
  await client.end();
}
