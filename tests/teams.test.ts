import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db, scoped } from "../lib/db";
import { invitations, user } from "../db/schema";
import { enter, manage, roster } from "../lib/teams";
import { renderMail } from "../lib/system-mail";

test("React Email renders HTML and plain text with trusted links", async () => {
  const base = "https://example.org";
  const verify = await renderMail({ kind: "verify", token: "testtoken" }, base);
  assert.match(verify.text, /testtoken/);
  const invite = await renderMail(
    { kind: "invite", code: "one-time", team: "<script>test<\/script>" },
    base,
  );
  assert.match(invite.text, /one-time/);
  assert.match(invite.html, /https:\/\/example.org\/#invite=one-time/);
  assert.doesNotMatch(invite.html, /<script>/);
});

test(
  "team boundaries, invitation lifecycle and roster changes",
  { skip: !process.env.ISOLATION_TEST_TENANT },
  async () => {
    const runtime = db();
    try {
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
      const { membership } = await import("../db/schema");
      const { sql } = await import("drizzle-orm");
      const [row] = await runtime.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('app.user_id',${owner.id},true)`,
        );
        return tx.select().from(membership);
      });
      const tenant = row.tenantId,
        team = row.teamId;
      assert.equal((await runtime.select().from(membership)).length, 0);
      const issue = async () => {
        const result = await manage(tenant, owner.id, {
          kind: "invite",
          email: member.email,
          team,
        });
        assert.ok(result);
        return result;
      };
      await assert.rejects(
        manage(tenant, other.id, { kind: "rename", team, name: "Wrong" }),
      );
      await assert.rejects(
        manage(tenant, owner.id, { kind: "remove", member: owner.id }),
      );
      const revoked = await issue();
      await manage(tenant, owner.id, { kind: "revoke", id: revoked.id });
      const join = (code: string, email = member.email) =>
        enter(member.id, email, { mode: "join", code });
      await assert.rejects(join(revoked.code));
      const expired = await issue();
      // Confirm invitations are invisible outside their tenant.
      assert.equal(
        (await scoped(randomUUID(), (tx) => tx.select().from(invitations)))
          .length,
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
      await assert.rejects(join(expired.code));
      const { code } = await issue();
      await assert.rejects(join(code, other.email));
      await join(code);
      await assert.rejects(
        manage(tenant, member.id, { kind: "rename", team, name: "Denied" }),
      );
      await manage(tenant, owner.id, {
        kind: "create",
        member: member.id,
        name: "Sales",
      });
      assert.equal((await roster(tenant, true)).groups.length, 2);
      await manage(tenant, owner.id, { kind: "move", member: member.id, team });
      assert.equal((await roster(tenant, true)).groups.length, 1);
      await manage(tenant, owner.id, { kind: "remove", member: member.id });
      await assert.rejects(join(code));
      assert.equal((await roster(tenant, true)).members.length, 1);
    } finally {
      await runtime.$client.end();
    }
  },
);
