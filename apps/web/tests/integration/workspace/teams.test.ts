import { randomUUID } from "node:crypto";

import { test, assert, expect } from "vitest";

import { db, scoped } from "@/lib/db";
import { enter, manage, roster } from "@/lib/workspace/teams";
import { invitations, user } from "@letterdesk/database/schema";

test("team boundaries, invitation lifecycle and roster changes", async () => {
  const runtime = db();
  const [owner, member, other] = await runtime
    .insert(user)
    .values(
      ["Owner", "Member", "Other"].map((name) => ({
        id: randomUUID(),
        email: randomUUID() + "@example.org",
        name,
        emailVerified: true,
      })),
    )
    .returning();

  await enter(owner.id, owner.email, { mode: "create", name: "Support" });
  await enter(other.id, other.email, { mode: "create", name: "Other" });
  const { membership } = await import("@letterdesk/database/schema");
  const { sql } = await import("drizzle-orm");
  const [row] = await runtime.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id',${owner.id},true)`);

    return tx.select().from(membership);
  });

  const tenant = row.tenantId;
  const team = row.teamId;
  assert.strictEqual((await runtime.select().from(membership)).length, 0);
  const issue = async () => {
    const result = await manage(tenant, owner.id, {
      kind: "invite",
      email: member.email,
      team,
    });

    assert.ok(result);

    return result;
  };

  await expect(
    manage(tenant, other.id, { kind: "rename", team, name: "Wrong" }),
  ).rejects.toThrow("Forbidden");

  await expect(
    manage(tenant, owner.id, { kind: "remove", member: owner.id }),
  ).rejects.toThrow("Unknown member");

  const revoked = await issue();
  await manage(tenant, owner.id, { kind: "revoke", id: revoked.id });
  const join = (code: string, email = member.email) =>
    enter(member.id, email, { mode: "join", code });

  await expect(join(revoked.code)).rejects.toThrow("Invalid invitation");
  const expired = await issue();
  // Confirm invitations are invisible outside their tenant.
  assert.strictEqual(
    (await scoped(randomUUID(), (tx) => tx.select().from(invitations))).length,
    0,
  );

  const { Client } = await import("pg");
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query(
      "update team_invites set expires=now()-interval '1 minute' where id=$1",
      [expired.id],
    );
  } finally {
    await client.end();
  }

  await expect(join(expired.code)).rejects.toThrow("Invalid invitation");
  const { code } = await issue();
  await expect(join(code, other.email)).rejects.toThrow("Invalid invitation");
  await join(code);
  await expect(
    manage(tenant, member.id, { kind: "rename", team, name: "Denied" }),
  ).rejects.toThrow("Forbidden");

  await manage(tenant, owner.id, {
    kind: "create",
    member: member.id,
    name: "Sales",
  });

  assert.strictEqual((await roster(tenant, true)).groups.length, 2);
  await manage(tenant, owner.id, { kind: "move", member: member.id, team });
  assert.strictEqual((await roster(tenant, true)).groups.length, 1);
  await manage(tenant, owner.id, { kind: "remove", member: member.id });
  await expect(join(code)).rejects.toThrow("Invalid invitation");
  assert.strictEqual((await roster(tenant, true)).members.length, 1);
});
