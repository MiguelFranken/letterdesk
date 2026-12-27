import { randomUUID } from "node:crypto";

import { Client } from "pg";
import { expect, inject, test } from "vitest";

import { db, scoped } from "@/lib/db";
import { auditDetails, securityRow } from "@letterdesk/database/audit";
import type { AuditDetails } from "@letterdesk/database/audit";
import { session, teams } from "@letterdesk/database/schema";

import { addMember, createTenant } from "../support/fixtures";

async function workspace() {
  const tenant = await createTenant();
  const team = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Synthetic" }),
  );

  async function login(owner: boolean) {
    const member = await addMember(tenant, team, randomUUID(), owner);
    const token = randomUUID();
    await db()
      .insert(session)
      .values({
        id: randomUUID(),
        token,
        userId: member.userId,
        expiresAt: new Date(Date.now() + 60_000),
      });

    return token;
  }

  return { tenant, owner: await login(true), member: await login(false) };
}

test("runtime cannot mutate, read directly, assume a privileged role or forge audit identity", async () => {
  const first = await workspace();
  const second = await workspace();
  const runtime = new Client({
    connectionString: inject("postgres").LETTERDESK_DATABASE_URL,
  });

  await runtime.connect();
  try {
    await runtime.query("select set_config('app.tenant_id',$1,false)", [
      first.tenant,
    ]);

    const history = (token: string) =>
      runtime.query("select * from public.security_history($1,null,null)", [
        token,
      ]);

    for (const statement of [
      "select * from public.security_audit_events",
      "select * from public.audit_salts",
      "insert into public.security_audit_events default values",
      "update public.security_audit_events set outcome = 'success'",
      "delete from public.security_audit_events",
      "truncate public.security_audit_events",
      "alter table public.security_audit_events disable row level security",
      "set role letterdesk_auditor",
      "set role letterdesk_eraser",
      "set role letterdesk_retention",
      "select * from public.expire_security_history()",
      "delete from public.security_expiry_runs",
      "select public.audit_member('test',true)",
      "select public.append_security_event(null,null,null,null,null,null,null,null,null,null)",
      "select public.audit_erasure(null,null,null,null,null,null,null,null)",
    ]) {
      await expect(runtime.query(statement)).rejects.toMatchObject({
        code: "42501",
      });
    }

    for (const token of [first.member, second.owner, randomUUID()]) {
      await expect(history(token)).rejects.toMatchObject({ code: "42501" });
    }

    const deny = (token: string, key: string, reason: string) =>
      runtime.query("select public.deny_erasure($1,$2,$3)", [
        token,
        key,
        reason,
      ]);

    const key = randomUUID();
    await expect(
      deny(second.owner, key, "reauth_required"),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(deny(first.owner, key, "content")).rejects.toMatchObject({
      code: "23514",
    });

    await deny(first.member, key, "not_owner");
    await deny(first.member, key, "not_owner");
    await expect(deny(first.owner, key, "reauth_required")).rejects.toThrow(
      "Conflicting security event key",
    );

    const rows = securityRow.array().parse((await history(first.owner)).rows);
    expect(rows.map((row) => row.action)).toEqual([
      "erasure.denied",
      "membership.add",
      "membership.add",
    ]);

    expect(rows.every((row) => row.workspace_ref === first.tenant)).toBe(true);
    expect(JSON.stringify(rows)).not.toContain(first.member);
  } finally {
    await runtime.end();
  }
});

test("channel updates fail closed, roll back atomically and omit secrets", async () => {
  const { tenant, owner } = await workspace();
  const runtime = new Client({
    connectionString: inject("postgres").LETTERDESK_DATABASE_URL,
  });

  await runtime.connect();
  try {
    await runtime.query("select set_config('app.tenant_id',$1,false)", [
      tenant,
    ]);

    const bind = (token: string) =>
      runtime.query("select set_config('app.audit_session',$1,false)", [token]);

    const save = () =>
      runtime.query(
        "insert into channels(tenant_id,kind,config) values($1,'resend','sentinel-secret')",
        [tenant],
      );

    await bind(randomUUID());
    await expect(save()).rejects.toMatchObject({ code: "42501" });
    await bind(owner);
    await runtime.query("begin");
    await save();
    await runtime.query("rollback");
    await save();

    const events = await runtime.query(
      "select * from public.security_history($1,null,null)",
      [owner],
    );

    const rows = securityRow.array().parse(events.rows);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      actor_kind: "member",
      action: "channel.create",
    });

    expect(JSON.stringify(rows)).not.toContain("sentinel-secret");
  } finally {
    await runtime.end();
  }
});

const completion = {
  action: "erasure.completed",
  actorKind: "system",
  targetKind: "workspace",
  outcome: "success",
  affectedCount: 0,
  reason: null,
} satisfies AuditDetails;

test("security vocabulary rejects unbounded data and invalid combinations at both boundaries", async () => {
  expect(
    auditDetails.safeParse({ ...completion, body: "forbidden" }).success,
  ).toBe(false);

  const admin = new Client({
    connectionString: inject("postgres").DATABASE_URL,
  });

  await admin.connect();
  try {
    // The test administrator bypasses RLS to exercise the CHECK independently.
    const insert = async (
      value: Partial<Record<keyof AuditDetails, string | number | null>>,
    ) => {
      const row = { ...completion, ...value };

      return admin.query(
        `
        insert into public.security_audit_events(
          workspace_ref,actor_ref,target_ref,event_key,correlation_id,
          action,actor_kind,target_kind,outcome,affected_count,reason
        ) values(
          gen_random_uuid(),repeat('0',64),repeat('1',64),gen_random_uuid(),gen_random_uuid(),
          $1,$2,$3,$4,$5,$6
        ) returning *
      `,
        [
          row.action,
          row.actorKind,
          row.targetKind,
          row.outcome,
          row.affectedCount,
          row.reason,
        ],
      );
    };

    for (const change of [
      { action: "unknown" },
      { actorKind: "member" },
      { targetKind: "key" },
      { outcome: "failure" },
      { affectedCount: -1 },
      { affectedCount: null },
      { reason: "secret" },
      { action: "erasure.failed", outcome: "failure", affectedCount: null },
    ]) {
      expect(auditDetails.safeParse({ ...completion, ...change }).success).toBe(
        false,
      );

      await expect(insert(change)).rejects.toMatchObject({ code: "23514" });
    }

    await admin.query("begin");
    for (const variant of auditDetails.options) {
      const { action, actorKind, targetKind, outcome, reason, affectedCount } =
        variant.shape;

      const actions = "options" in action ? action.options : [action.value];
      const actors =
        "options" in actorKind ? actorKind.options : [actorKind.value];

      const targets =
        "options" in targetKind ? targetKind.options : [targetKind.value];

      const reasons =
        "options" in reason
          ? reason.options
          : ["value" in reason ? reason.value : null];

      for (const name of actions) {
        for (const code of reasons) {
          const value = auditDetails.parse({
            action: name,
            actorKind: actors[0],
            targetKind: targets[0],
            outcome: outcome.value,
            reason: code,
            affectedCount: affectedCount.safeParse(null).success ? null : 0,
          });

          const result = await insert(value);
          expect(securityRow.safeParse(result.rows[0]).success).toBe(true);
        }
      }
    }
  } finally {
    await admin.query("rollback");
    await admin.end();
  }
});

test("operator expiry removes only events older than 365 days and leaves count evidence", async () => {
  const { tenant } = await workspace();
  const admin = new Client({
    connectionString: inject("postgres").DATABASE_URL,
  });

  await admin.connect();
  try {
    await admin.query("begin");
    await admin.query(
      `insert into public.security_audit_events(
        occurred_at,workspace_ref,actor_ref,target_ref,event_key,correlation_id,
        action,actor_kind,target_kind,outcome
      ) values (
        now() - interval '366 days',$1,repeat('0',64),repeat('1',64),gen_random_uuid(),gen_random_uuid(),
        'channel.change','system','channel','success'
      )`,
      [tenant],
    );

    const result = await admin.query<{ run_id: string; removed: string }>(
      "select * from public.expire_security_history()",
    );

    expect(result.rows[0].removed).toBe("1");
    const evidence = await admin.query(
      "select removed from public.security_expiry_runs where run_id=$1",
      [result.rows[0].run_id],
    );

    expect(evidence.rows).toEqual([{ removed: "1" }]);
    const remaining = await admin.query(
      "select action from public.security_audit_events where workspace_ref=$1",
      [tenant],
    );

    expect(remaining.rows).toEqual([
      { action: "membership.add" },
      { action: "membership.add" },
    ]);
  } finally {
    await admin.query("rollback");
    await admin.end();
  }
});
