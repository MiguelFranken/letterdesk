"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";

import {
  configured,
  memoryText,
  readMemory,
  saveMemory,
} from "@/lib/agent/memory";
import { scoped } from "@/lib/db";
import { requireIdentity } from "@/lib/workspace/session";
import { teams } from "@letterdesk/database/schema";

export async function teamMemory(
  teamId: string,
  changes?: { text: string; revision: string },
) {
  const { owner, tenant } = await requireIdentity();
  if (!owner) {
    throw Error("Forbidden");
  }

  const team = z.uuid().parse(teamId);
  const [group] = await scoped(tenant, (tx) =>
    tx.select({ id: teams.id }).from(teams).where(eq(teams.id, team)),
  );

  if (!group) {
    throw Error("Forbidden");
  }

  if (!configured()) {
    return null;
  }

  const current = await readMemory(tenant, team);
  if (!changes) {
    return { text: current.text, revision: current.revision };
  }

  const { text, revision } = z
    .object({ text: memoryText, revision: z.string() })
    .parse(changes);

  if (revision !== current.revision) {
    throw Error("Memory changed");
  }

  return {
    text,
    revision: await saveMemory(tenant, team, { ...current, text }),
  };
}
