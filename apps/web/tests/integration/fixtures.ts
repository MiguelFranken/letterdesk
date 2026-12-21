import { db } from "@/lib/db";
import { tenants } from "@/db/schema";

export async function createTenant() {
  const [tenant] = await db()
    .insert(tenants)
    .values({ name: "Test workspace" })
    .returning();
  return tenant.id;
}
