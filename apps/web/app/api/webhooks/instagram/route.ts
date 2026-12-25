import { timingSafeEqual } from "node:crypto";

import { waitUntil } from "@vercel/functions";
import { start } from "workflow/api";

import { destination, instagram } from "@/lib/channels/instagram";
import {
  directMessages,
  verifySignature,
} from "@/lib/channels/instagram-events";
import { prepareDraft } from "@/lib/drafts/session";
import { saveIncoming } from "@/lib/inbox/events";
import { processInbox } from "@/lib/process";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const challenge = params.get("hub.challenge");
  const token = Buffer.from(params.get("hub.verify_token") ?? "");
  const expected = Buffer.from(process.env.META_VERIFY_TOKEN ?? "");

  if (
    expected.length < 16 ||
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

  const secret = process.env.META_APP_SECRET;
  if (!secret) {
    return new Response(null, { status: 503 });
  }

  const body = Buffer.from(await request.arrayBuffer());
  if (!verifySignature(body, signature, secret)) {
    return new Response(null, { status: 401 });
  }

  let incoming;
  try {
    incoming = directMessages(body);
  } catch {
    return new Response(null, { status: 400 });
  }

  for (const message of incoming) {
    const tenant = await destination(message.accountId);
    if (!tenant) {
      continue;
    }

    const channel = await instagram.readChannel(tenant);
    if (!channel?.enabled || channel.config.accountId !== message.accountId) {
      continue;
    }

    const work = await saveIncoming(tenant, message);
    if (work && (work.assessment || work.drafts.length)) {
      try {
        await start(processInbox, [tenant, work, true]);
        for (const draft of work.drafts) {
          waitUntil(prepareDraft(tenant, draft.id));
        }
      } catch {
        return new Response(null, { status: 503 });
      }
    }
  }

  return new Response(null, { status: 200 });
}
