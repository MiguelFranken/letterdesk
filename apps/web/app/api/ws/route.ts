import { upgradeWebSocket, waitUntil } from "@vercel/functions";

import { authUrl, unconfiguredPreview } from "@/lib/api/origin";
import { flushNotifications } from "@/lib/db";
import { InboxHub } from "@/lib/realtime/hub";
import { auth, identity, membershipFor } from "@/lib/workspace/session";

const hub = new InboxHub();

export async function GET(request: Request) {
  if (!process.env.REDIS_URL || unconfiguredPreview()) {
    return new Response(null, { status: 503 });
  }

  if (request.headers.get("origin") !== new URL(authUrl()).origin) {
    return new Response(null, { status: 403 });
  }

  if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
    return new Response(null, { status: 426 });
  }

  const who = await identity();
  if (!who) {
    return new Response(null, { status: 401 });
  }

  const headers = new Headers({ cookie: request.headers.get("cookie") ?? "" });

  async function authorized() {
    const session = await auth().api.getSession({ headers });
    if (!session || session.user.id !== who?.userId) {
      return false;
    }

    const member = await membershipFor(session.user.id);

    return member?.tenant === who.tenant && member.team === who.team;
  }

  waitUntil(flushNotifications(who.tenant));

  return upgradeWebSocket((socket) => hub.join(socket, who, authorized), {
    maxPayload: 256,
  });
}
