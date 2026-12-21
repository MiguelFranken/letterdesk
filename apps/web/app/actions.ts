"use server";
import { receivedDigest } from "@/lib/revision";
import { messages, notes, settlements } from "@/db/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import { noteInput, replyInput, settlementInput } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import { scoped } from "@/lib/db";
import { requireIdentity } from "@/lib/session";
import { deliver, receive } from "@/lib/process";
import { subjectLine } from "@/lib/mail";
import { active, resendAdapter, saveConnector } from "@/lib/connectors/resend";

export async function configure(form: FormData) {
  const who = await requireIdentity();
  if (!who.owner) throw Error("Forbidden");
  const ok = await saveConnector(who.tenant, form);
  if (ok) {
    revalidatePath("/settings", "layout");
    revalidatePath("/");
  }
  return ok;
}

export async function sync() {
  const { tenant } = await requireIdentity();
  const { config, version } = await active(tenant);
  if (config.mode === "bridge") throw Error("Manual import disabled");
  const { data, error } = await resendAdapter
    .client(config)
    .emails.receiving.list({ limit: 20 });
  if (error) throw Error("Sync failed");
  const ids = data.data
    .filter((m) =>
      (m.received_for?.length ? m.received_for : m.to).some(
        (v) => v.toLowerCase() === config.address,
      ),
    )
    .map((m) => m.id)
    .reverse();
  if (!ids.length) return 0;
  const existing = await scoped(tenant, (tx) =>
    tx
      .select({ providerId: messages.providerId })
      .from(messages)
      .where(inArray(messages.providerId, ids)),
  );
  const fresh = ids.filter((id) => !existing.some((m) => m.providerId === id));
  for (const id of fresh) await start(receive, [tenant, version, id]);
  return fresh.length;
}

export async function reply(thread: string, text: string, id: string) {
  const { tenant } = await requireIdentity();
  const input = replyInput.parse({ thread, text, id });
  const { config, version } = await active(tenant);
  const inserted = await scoped(tenant, async (tx) => {
    const [m] = await tx
      .select({ sender: messages.sender, subject: messages.subject })
      .from(messages)
      .where(
        and(
          eq(messages.thread, input.thread),
          eq(messages.recipient, config.address),
          eq(messages.status, "received"),
        ),
      )
      .orderBy(desc(messages.created_at))
      .limit(1);
    if (!m) throw Error("Unknown thread");
    return tx
      .insert(messages)
      .values({
        tenantId: tenant,
        id: input.id,
        thread: input.thread,
        sender: config.address,
        recipient: m.sender,
        subject: subjectLine(m.subject),
        body: input.text,
        status: "pending",
      })
      .onConflictDoNothing()
      .returning({ id: messages.id });
  });
  if (inserted.length) {
    try {
      await start(deliver, [tenant, version, input.id]);
    } catch {
      await scoped(tenant, (tx) =>
        tx
          .update(messages)
          .set({ status: "failed" })
          .where(
            and(eq(messages.id, input.id), eq(messages.status, "pending")),
          ),
      );
    }
  }
  revalidatePath("/");
}
export async function setSettled(input: unknown) {
  const { tenant } = await requireIdentity();
  const { thread, settled, received } = settlementInput.parse(input);
  const digest = receivedDigest(received);
  const ok = await scoped(tenant, async (tx) => {
    const rows = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.thread, thread), eq(messages.status, "received")));
    if (receivedDigest(rows.map((m) => m.id)) !== digest) return false;
    if (settled)
      await tx
        .insert(settlements)
        .values({ tenantId: tenant, thread, receivedDigest: digest })
        .onConflictDoUpdate({
          target: [settlements.tenantId, settlements.thread],
          set: { receivedDigest: digest, settledAt: new Date() },
        });
    else
      await tx
        .delete(settlements)
        .where(
          and(
            eq(settlements.thread, thread),
            eq(settlements.receivedDigest, digest),
          ),
        );
    return true;
  });
  revalidatePath("/");
  return ok;
}
export async function addNote(input: unknown) {
  const { tenant, name } = await requireIdentity();
  const data = noteInput.parse(input);
  await scoped(tenant, async (tx) => {
    const [parent] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(eq(messages.thread, data.thread), eq(messages.status, "received")),
      )
      .limit(1);
    if (!parent) throw Error("Unknown thread");
    await tx.insert(notes).values({ ...data, tenantId: tenant, author: name });
  });
  revalidatePath("/");
}
