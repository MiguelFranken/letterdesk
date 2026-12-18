import { emailEvent } from "@/lib/validation";
import { start } from "workflow/api";
import { receive } from "@/lib/process";
import { mail } from "@/lib/db";
export async function POST(req: Request) {
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
  if (
    !webhookSecret ||
    !process.env.RESEND_API_KEY ||
    !process.env.INBOX_ADDRESS
  )
    return new Response(null, { status: 503 });
  let event;
  try {
    event = mail().webhooks.verify({
      payload: await req.text(),
      headers: {
        id: req.headers.get("svix-id") ?? "",
        timestamp: req.headers.get("svix-timestamp") ?? "",
        signature: req.headers.get("svix-signature") ?? "",
      },
      webhookSecret,
    });
  } catch {
    return new Response(null, { status: 401 });
  }
  if (event.type === "email.received") {
    const parsed = emailEvent.safeParse(event);
    if (!parsed.success) return new Response(null, { status: 422 });
    await start(receive, [parsed.data.data.email_id]);
  }
  return new Response(null, { status: 204 });
}
