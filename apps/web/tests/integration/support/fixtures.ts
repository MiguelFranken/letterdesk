import { randomUUID } from "node:crypto";

import { db, scoped } from "@/lib/db";
import { bindSession } from "@/lib/workspace/audit";
import {
  tenants,
  user,
  membership,
  session,
} from "@letterdesk/database/schema";

export async function createTenant() {
  const [tenant] = await db()
    .insert(tenants)
    .values({ name: "Test workspace" })
    .returning();

  return tenant.id;
}

export async function addMember(
  tenant: string,
  team: string,
  userId: string,
  owner = false,
) {
  await db()
    .insert(user)
    .values({
      id: userId,
      email: randomUUID() + "@example.org",
      name: "Test",
      emailVerified: true,
    });

  await scoped(tenant, (tx) =>
    tx
      .insert(membership)
      .values({ tenantId: tenant, userId, teamId: team, owner }),
  );

  return { tenant, userId, owner, team };
}

export async function signedIn<
  T extends { tenant: string; userId: string; owner: boolean },
>(member: T) {
  const token = randomUUID();
  await db()
    .insert(session)
    .values({
      id: randomUUID(),
      userId: member.userId,
      token,
      expiresAt: new Date(Date.now() + 60_000),
    });

  return bindSession(member, token);
}
