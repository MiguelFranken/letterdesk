import { eq } from "drizzle-orm";

import { configured, readMemory } from "@/lib/agent/memory";
import { scoped } from "@/lib/db";
import { teams } from "@letterdesk/database/schema";

export async function loadTeamMemory(tenant: string, team: string) {
  const [group] = await scoped(tenant, (tx) =>
    tx.select({ id: teams.id }).from(teams).where(eq(teams.id, team)),
  );

  if (!group) {
    throw Error("Forbidden");
  }

  return configured() ? readMemory(tenant, team) : null;
}
