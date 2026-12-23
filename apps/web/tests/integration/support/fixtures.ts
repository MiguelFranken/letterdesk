import { tenants } from "@/db/schema";
import { db } from "@/lib/db";

export async function createTenant() {
  const [tenant] = await db()
    .insert(tenants)
    .values({ name: "Test workspace" })
    .returning();

  return tenant.id;
}

import { randomUUID } from "node:crypto";

import { user, membership } from "@/db/schema";
import { scoped } from "@/lib/db";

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
