import { start } from "workflow/api";

import { receiver, verifyBridge } from "@/lib/channels/ingress";
import { saveIncoming } from "@/lib/inbox/events";
import { processInbox } from "@/lib/process";

export async function POST(request: Request) {
  if (!request.headers.has("x-bridge-signature")) {
    return new Response(null, { status: 401 });
  }

  const route = await receiver(request, "bridge");
  if (!route) {
    return new Response(null, { status: 404 });
  }

  const result = await verifyBridge(request, route.config);
  if (typeof result === "number") {
    return new Response(null, { status: result });
  }

  const work = await saveIncoming(route.tenant, result);
  if (work && (work.assessment || work.drafts.length)) {
    try {
      await start(processInbox, [route.tenant, work]);
    } catch {
      // A repeated delivery resumes the persisted work without reinserting mail.
      return new Response(null, {
        status: 503,
        headers: { "Retry-After": "5" },
      });
    }
  }

  return new Response(null, { status: 204 });
}
