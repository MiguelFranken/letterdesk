import { timingSafeEqual } from "node:crypto";

import { start } from "workflow/api";
import { z } from "zod";

import { instagram } from "@/lib/channels/instagram";
import {
  directMessages,
  verifySignature,
} from "@/lib/channels/instagram-events";
import { saveIncoming } from "@/lib/inbox/events";
import { processInbox } from "@/lib/process";

async function receiver(params: URLSearchParams) {
  const tenant = params.get("workspace");
  if (!tenant || !z.uuid().safeParse(tenant).success) {
    return;
  }

  const channel = await instagram.readChannel(tenant);
  if (channel?.enabled) {
    return { tenant, config: channel.config };
  }
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const route = await receiver(params);
  const challenge = params.get("hub.challenge");
  const token = Buffer.from(params.get("hub.verify_token") ?? "");
  const expected = Buffer.from(route?.config.verifyToken ?? "");

  if (
    !route ||
    params.get("hub.mode") !== "subscribe" ||
    !challenge ||
    token.length !== expected.length ||
    !timingSafeEqual(token, expected)
  ) {
    return new Response(null, { status: 403 });
  }

  return new Response(challenge, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  const signature = request.headers.get("x-hub-signature-256");
  if (!signature) {
    return new Response(null, { status: 401 });
  }

  const route = await receiver(new URL(request.url).searchParams);
  if (!route) {
    return new Response(null, { status: 404 });
  }

  const body = Buffer.from(await request.arrayBuffer());
  if (!verifySignature(body, signature, route.config.appSecret)) {
    return new Response(null, { status: 401 });
  }

  let incoming;
  try {
    incoming = directMessages(body, route.config.accountId);
  } catch {
    return new Response(null, { status: 400 });
  }

  for (const message of incoming) {
    const work = await saveIncoming(route.tenant, message);
    if (work && (work.assessment || work.drafts.length)) {
      try {
        await start(processInbox, [route.tenant, work]);
      } catch {
        return new Response(null, { status: 503 });
      }
    }
  }

  return new Response(null, { status: 200 });
}
