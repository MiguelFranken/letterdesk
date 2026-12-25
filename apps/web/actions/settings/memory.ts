"use server";

import { z } from "zod";

import { memoryText, saveMemory } from "@/lib/agent/memory";
import { loadTeamMemory } from "@/lib/settings/memory";
import { requireIdentity } from "@/lib/workspace/session";

export async function teamMemory(
  teamId: string,
  changes?: { text: string; revision: string },
) {
  const { owner, tenant } = await requireIdentity();
  if (!owner) {
    throw Error("Forbidden");
  }

  const team = z.uuid().parse(teamId);
  const current = await loadTeamMemory(tenant, team);
  if (!current) {
    return null;
  }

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
