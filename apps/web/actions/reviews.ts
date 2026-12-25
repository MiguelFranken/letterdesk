"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import { queueReply } from "@/lib/api/commands";
import { scoped } from "@/lib/db";
import { replyInput } from "@/lib/inbox/validation";
import { requireIdentity } from "@/lib/workspace/session";
import { seal, unseal } from "@/lib/workspace/vault";
import { drafts } from "@letterdesk/database/schema";

const reviewSchema = z.object({
  original: z.string().max(30_000).optional(),
  id: z.uuid(),
  version: z.uuid(),
  text: replyInput.shape.text,
});

export async function reviewDraft(data: z.infer<typeof reviewSchema>) {
  const { tenant, team, userId, name } = await requireIdentity();
  const { id, version, text, original } = reviewSchema.parse(data);
  const next = crypto.randomUUID();
  const [saved] = await scoped(tenant, (tx) =>
    tx
      .update(drafts)
      .set({
        body: text,
        version: next,
        // Reviewing an unchanged draft must preserve its last editor.
        editedBy: sql`case when ${drafts.body} <> ${text} then ${name} else ${drafts.editedBy} end`,
      })
      .where(
        and(
          eq(drafts.teamId, team),
          eq(drafts.id, id),
          eq(drafts.version, version),
        ),
      )
      .returning({ thread: drafts.thread }),
  );

  if (!saved) {
    throw Error("Draft changed");
  }

  const ticket = seal(tenant, "review:" + team + ":" + userId, {
    thread: saved.thread,
    original,
    id,
    version: next,
    expires: Date.now() + 300_000,
  });

  revalidatePath("/inbox");

  return { ticket, version: next };
}

export async function discardDraft(id: string, version: string) {
  const { tenant, team } = await requireIdentity();
  const removed = await scoped(tenant, (tx) =>
    tx
      .delete(drafts)
      .where(
        and(
          eq(drafts.teamId, team),
          eq(drafts.id, z.uuid().parse(id)),
          eq(drafts.version, z.uuid().parse(version)),
        ),
      )
      .returning({ id: drafts.id }),
  );

  if (!removed.length) {
    throw Error("Draft changed");
  }

  revalidatePath("/inbox");
}

export async function confirmDraft(ticket: string) {
  const { tenant, team, userId } = await requireIdentity();
  const approved = z
    .object({
      thread: z.uuid(),
      id: z.uuid(),
      version: z.uuid(),
      original: z.string().max(30_000).optional(),
      expires: z.number().min(Date.now()),
    })
    .parse(
      unseal(
        tenant,
        "review:" + team + ":" + userId,
        z.string().max(180_000).parse(ticket),
      ),
    );

  await queueReply(
    tenant,
    approved.thread,
    approved.id,
    {
      ...approved,
      team,
    },
    undefined,
    { team, draft: approved.original },
  );

  revalidatePath("/inbox");
}
