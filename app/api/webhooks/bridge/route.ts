import { createHmac, timingSafeEqual } from "node:crypto";
import { address } from "@/lib/mail";
import { inbound } from "@/lib/validation";
import { saveIncoming } from "@/lib/inbound";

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
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return status(422);
  }
  const parsed = inbound.safeParse(body);
  if (!parsed.success) return status(422);
  if (
    process.env.INBOX_ADDRESS &&
    address(process.env.INBOX_ADDRESS) !== parsed.data.recipient
  )
    return status(403);
  await saveIncoming(parsed.data);
  return status(204);
}
