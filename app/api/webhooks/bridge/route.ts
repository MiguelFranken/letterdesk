import { createHmac, timingSafeEqual } from "node:crypto";
import { address } from "@/lib/mail";
import { db } from "@/lib/db";

export async function POST(request: Request) {
  const secret = process.env.LETTERDESK_BRIDGE_SECRET;
  const status = (code: number) => new Response(null, { status: code });
  if (!secret || secret.length < 32) return status(503);
  const time = request.headers.get("x-bridge-time") ?? "";
  const signature = request.headers.get("x-bridge-signature") ?? "";
  if (
    !/^\d{13}$/.test(time) ||
    Math.abs(Date.now() - Number(time)) > 300000 ||
    !/^[a-f0-9]{64}$/.test(signature)
  )
    return status(401);
  const raw = await request.text();
  const digest = createHmac("sha256", secret)
    .update(time + "." + raw)
    .digest();
  if (!timingSafeEqual(digest, Buffer.from(signature, "hex")))
    return status(401);
  let m;
  try {
    m = JSON.parse(raw);
    if (
      !m.id ||
      ![m.id, m.text, m.subject, m.createdAt, m.sender, m.recipient].every(
        (x) => typeof x === "string",
      ) ||
      ![m.parent, m.messageId].every(
        (x) => x === null || typeof x === "string",
      ) ||
      !Number.isFinite(Date.parse(m.createdAt)) ||
      address(m.sender) !== m.sender ||
      address(m.recipient) !== m.recipient
    )
      return status(422);
    if (
      process.env.INBOX_ADDRESS &&
      address(process.env.INBOX_ADDRESS) !== m.recipient
    )
      return status(403);
  } catch {
    return status(422);
  }
  await db()`insert into messages(thread,provider_id,internet_id,sender,recipient,subject,body,status,created_at)
 values(coalesce((select thread from messages where internet_id=${m.parent} and
 ((sender=${m.sender} and recipient=${m.recipient}) or (sender=${m.recipient} and recipient=${m.sender})) limit 1),gen_random_uuid()),
 ${m.id},${m.messageId},${m.sender},${m.recipient},${m.subject},${m.text},'received',${m.createdAt})
 on conflict(provider_id) do nothing`;
  return status(204);
}
