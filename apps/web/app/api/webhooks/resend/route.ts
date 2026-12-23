import { start } from "workflow/api";

import { receiver, verifyEvent } from "@/lib/channels/ingress";
import { emailEvent } from "@/lib/inbox/validation";
import { receive } from "@/lib/process";

export async function POST(req: Request) {
  if (!req.headers.has("svix-signature")) {
    return new Response(null, { status: 401 });
  }

  const route = await receiver(req, "webhook");
  if (!route) {
    return new Response(null, { status: 404 });
  }

  const event = await verifyEvent(req, route.config).catch(() => null);
  if (!event) {
    return new Response(null, { status: 401 });
  }

  if (event.type === "email.received") {
    const parsed = emailEvent.safeParse(event);
    if (!parsed.success) {
      return new Response(null, { status: 422 });
    }

    await start(receive, [
      route.tenant,
      route.version,
      parsed.data.data.email_id,
    ]);
  }

  return new Response(null, { status: 204 });
}
