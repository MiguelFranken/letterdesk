import { randomBytes, randomUUID, createHash } from "node:crypto";

import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";

import {
  oauthConsent,
  oauthRefreshToken,
  oauthAccessToken,
  teams,
  tenants,
  membership,
  invitations,
  user,
} from "@letterdesk/database/schema";

import { scoped } from "../db";
import type { Transaction } from "../db";

const name = z.string().trim().min(1).max(80);
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

const entry = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("create"), name }),
  z.object({
    mode: z.literal("join"),
    code: z
      .string()
      .trim()
      .regex(/^[\da-f-]{36}\.[\w-]{43}$/),
  }),
]);

export async function enter(userId: string, email: string, input: unknown) {
  const data = entry.parse(input);
  const tenantId =
    data.mode === "create"
      ? randomUUID()
      : z.uuid().parse(data.code.split(".")[0]);

  await scoped(tenantId, async (tx) => {
    let teamId: string;
    if (data.mode === "create") {
      await tx.insert(tenants).values({ id: tenantId, name: data.name });
      teamId = randomUUID();
      await tx.insert(teams).values({ tenantId, id: teamId, name: data.name });
    } else {
      const [invite] = await tx
        .delete(invitations)
        .where(
          and(
            eq(invitations.email, email.toLowerCase()),
            eq(invitations.digest, digest(data.code)),
            gt(invitations.expires, sql`now()`),
          ),
        )
        .returning();

      if (!invite) {
        throw Error("Invalid invitation");
      }

      teamId = invite.teamId;
    }

    await tx
      .insert(membership)
      .values({ userId, teamId, tenantId, owner: data.mode === "create" });
  });
}

function selectGroups(tx: Transaction) {
  return tx
    .select({ id: teams.id, name: teams.name })
    .from(teams)
    .orderBy(teams.name);
}

export function teamGroups(tenant: string) {
  return scoped(tenant, selectGroups);
}

export function roster(tenant: string, owner: boolean) {
  return scoped(tenant, async (tx) => {
    const groups = await selectGroups(tx);
    const members = await tx
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        owner: membership.owner,
        team: membership.teamId,
      })
      .from(membership)
      .innerJoin(user, eq(user.id, membership.userId))
      .orderBy(user.name);

    const invites = owner
      ? await tx
          .select({
            id: invitations.id,
            team: invitations.teamId,
            expires: invitations.expires,
            email: invitations.email,
          })
          .from(invitations)
          .where(gt(invitations.expires, sql`now()`))
      : [];

    return { groups, members, invites, owner };
  });
}

export type Roster = Awaited<ReturnType<typeof roster>>;
const id = z.uuid();
const member = z.string().min(1).max(128);
const command = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("invite"),
    team: id,
    email: z.email().max(254).toLowerCase(),
  }),
  z.object({ kind: z.literal("revoke"), id }),
  z.object({ kind: z.literal("rename"), team: id, name }),
  z.object({ kind: z.literal("move"), member, team: id }),
  z.object({ kind: z.literal("create"), member, name }),
  z.object({ kind: z.literal("remove"), member }),
]);

export type Command = z.infer<typeof command>;

export function manage(tenantId: string, userId: string, input: unknown) {
  const data = command.parse(input);

  return scoped(tenantId, async (tx) => {
    // Serialize changes to the roster so that the last member never leaves an empty team.
    const [owner] = await tx
      .select()
      .from(membership)
      .where(
        and(
          eq(membership.userId, userId),
          eq(membership.tenantId, tenantId),
          eq(membership.owner, true),
        ),
      )
      .for("update");

    if (!owner) {
      throw Error("Forbidden");
    }

    if (data.kind === "invite") {
      const [team] = await tx
        .select()
        .from(teams)
        .where(eq(teams.id, data.team));

      if (!team) {
        throw Error("Unknown team");
      }

      const open = await tx
        .select({ email: invitations.email })
        .from(invitations)
        .where(gt(invitations.expires, sql`now()`))
        .limit(10);

      if (open.length >= 10 || open.some((i) => i.email === data.email)) {
        throw Error("Invitation limit");
      }

      // Revoking invitations must not reset the workspace send budget.
      const key = "team-invite:" + tenantId;
      const budget = await tx.execute(sql`
        insert into auth_rate_limit (id, key, count, last_request)
        values (
          gen_random_uuid()::text,
          ${key},
          1,
          floor(extract(epoch from now()) * 1000)::bigint
        )
        on conflict (key) do update set
          count = case
            when auth_rate_limit.last_request < excluded.last_request - 3600000
              then 1
            else auth_rate_limit.count + 1
          end,
          last_request = case
            when auth_rate_limit.last_request < excluded.last_request - 3600000
              then excluded.last_request
            else auth_rate_limit.last_request
          end
        returning count
      `);

      if (Number(budget.rows[0].count) > 20) {
        throw Error("Hourly invite limit");
      }

      const code = tenantId + "." + randomBytes(32).toString("base64url");
      const [invite] = await tx
        .insert(invitations)
        .values({
          tenantId,
          teamId: data.team,
          digest: digest(code),
          email: data.email,
          expires: sql`now()+interval '24 hours'`,
        })
        .returning();

      return { code, email: data.email, team: team.name, id: invite.id };
    }

    if (data.kind === "revoke") {
      await tx.delete(invitations).where(eq(invitations.id, data.id));
    } else if (data.kind === "rename") {
      await tx
        .update(teams)
        .set({ name: data.name })
        .where(eq(teams.id, data.team));
    } else {
      const target = and(
        eq(membership.userId, data.member),
        eq(membership.tenantId, tenantId),
        eq(membership.owner, false),
      );

      const [person] = await tx.select().from(membership).where(target);
      if (!person) {
        throw Error("Unknown member");
      }

      // Delegated access must not resume when someone later rejoins their old team.
      for (const grant of [oauthAccessToken, oauthRefreshToken, oauthConsent]) {
        await tx
          .delete(grant)
          .where(
            and(
              eq(grant.userId, person.userId),
              eq(grant.referenceId, tenantId + ":" + person.teamId),
            ),
          );
      }

      if (data.kind === "remove") {
        await tx.delete(membership).where(target);
      } else {
        const teamId = data.kind === "create" ? randomUUID() : data.team;
        if (data.kind === "create") {
          await tx
            .insert(teams)
            .values({ tenantId, id: teamId, name: data.name });
        }

        await tx.update(membership).set({ teamId }).where(target);
      }

      await tx
        .delete(teams)
        .where(
          and(
            eq(teams.id, person.teamId),
            sql`not exists(select from membership where tenant_id=${tenantId} and team_id=${person.teamId})`,
          ),
        );
    }

    return null;
  });
}
