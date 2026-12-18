"use server";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import { db, mail } from "@/lib/db";
import { authenticated, login } from "@/lib/session";
import { deliver, receive } from "@/lib/process";
import { address, subjectLine } from "@/lib/mail";

export async function unlock(form: FormData) {
  if (!(await login(String(form.get("password"))))) return false;
  revalidatePath("/");
  return true;
}
export async function logout() {
  (await cookies()).delete("session");
  revalidatePath("/");
}
async function mailbox() {
  if (
    !(await authenticated()) ||
    !process.env.RESEND_API_KEY ||
    !process.env.INBOX_ADDRESS
  )
    throw Error("Unavailable");
  return address(process.env.INBOX_ADDRESS);
}
export async function sync() {
  const inbox = await mailbox();
  const { data, error } = await mail().emails.receiving.list({ limit: 20 });
  if (error) throw Error(error.name);
  const ids = data.data
    .filter((m) =>
      (m.received_for?.length ? m.received_for : m.to).some(
        (v) => v.toLowerCase() === inbox,
      ),
    )
    .map((m) => m.id)
    .reverse();
  const existing =
    await db()`select provider_id from messages where provider_id=any(${ids}::text[])`;
  const fresh = ids.filter((id) => !existing.some((m) => m.provider_id === id));
  for (const id of fresh) await start(receive, [id]);
  return fresh.length;
}
export async function reply(thread: string, text: string, id: string) {
  const inbox = await mailbox();
  if (!text.trim() || text.length > 30000) throw Error("Invalid reply");
  const sql = db();
  const [m] =
    await sql`select * from messages where thread=${thread} and recipient=${inbox} and status='received' order by created_at desc limit 1`;
  if (!m) throw Error("Unknown thread");
  const inserted =
    await sql`insert into messages(id,thread,sender,recipient,subject,body,status)
 values(${id},${thread},${inbox},${m.sender},${subjectLine(m.subject)},${text.trim()},'pending') on conflict do nothing returning id`;
  if (inserted.length) {
    try {
      await start(deliver, [id]);
    } catch {
      await sql`update messages set status='failed' where id=${id} and status='pending'`;
    }
  }
  revalidatePath("/");
}
