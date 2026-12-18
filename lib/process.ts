import { db, mail } from "./db";
import { address, parentId, replyHeaders } from "./mail";

export async function receive(id: string) {
  "use workflow";
  await importEmail(id);
}

async function importEmail(id: string) {
  "use step";
  const sql = db();
  if ((await sql`select id from messages where provider_id=${id}`).length)
    return;
  const { data: m, error } = await mail().emails.receiving.get(id);
  if (error) throw Error(error.name);
  const inbox = address(process.env.INBOX_ADDRESS!);
  if (
    !(m.received_for?.length ? m.received_for : m.to).some(
      (v) => v.trim().toLowerCase() === inbox,
    )
  )
    return;
  const sender = address(m.reply_to?.[0] || m.from);
  const parent = parentId(m.headers);
  const body =
    m.text?.trim() ||
    m.html
      ?.replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim() ||
    "(No text content)";
  await sql`insert into messages(thread,provider_id,internet_id,sender,recipient,subject,body,status,created_at)
 values(coalesce((select thread from messages where internet_id=${parent} and
 ((sender=${sender} and recipient=${inbox}) or (sender=${inbox} and recipient=${sender})) limit 1),gen_random_uuid()),
 ${id},${m.message_id},${sender},${inbox},${m.subject},${body},'received',${m.created_at})
 on conflict do nothing`;
}

export async function deliver(id: string) {
  "use workflow";
  try {
    await sendReply(id);
  } catch {
    await fail(id);
    return;
  }
  await updateHeaders(id);
}
async function fail(id: string) {
  "use step";
  await db()`update messages set status='failed' where id=${id} and status='pending'`;
}
async function sendReply(id: string) {
  "use step";
  const sql = db();
  const [m] =
    await sql`select m.*,p.internet_id as parent from messages m join lateral
 (select internet_id from messages where thread=m.thread and status='received' and created_at<=m.created_at order by created_at desc limit 1)p on true
 where m.id=${id} and m.status='pending' and m.created_at>now()-interval '23 hours'`;
  if (!m) {
    if (
      (await sql`select id from messages where id=${id} and status='sent'`)
        .length
    )
      return;
    throw Error("Expired reply");
  }
  if (m.sender !== address(process.env.INBOX_ADDRESS!))
    throw Error("Mailbox changed");
  const { data, error } = await mail().emails.send(
    {
      from: m.sender,
      to: m.recipient,
      text: m.body,
      subject: m.subject,
      headers: replyHeaders(m.parent),
    },
    { idempotencyKey: id },
  );
  if (error) throw Error(error.name);
  await sql`update messages set status='sent', provider_id=${data.id} where id=${id}`;
}
async function updateHeaders(id: string) {
  "use step";
  const sql = db();
  const [m] = await sql`select provider_id from messages where id=${id}`;
  const { data, error } = await mail().emails.get(m.provider_id);
  if (error || !data.message_id) throw Error("Message-ID unavailable");
  await sql`update messages set internet_id=${data.message_id} where id=${id}`;
}
