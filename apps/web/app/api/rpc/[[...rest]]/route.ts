import { RPCHandler } from "@orpc/server/fetch";
import { RequestLimitHandlerPlugin } from "@orpc/server/plugins";

import type { Actor } from "@/lib/api/access";
import { privateRouter } from "@/lib/api/inbox";
import { authUrl, unconfiguredPreview } from "@/lib/api/origin";
import { router } from "@/lib/api/router";
import { settingsRouter } from "@/lib/api/settings";
import { identity } from "@/lib/workspace/session";
import { scopes } from "@letterdesk/api-contract";

type Member = NonNullable<Awaited<ReturnType<typeof identity>>>;

const handler = new RPCHandler<{ who: Actor & Member }>(
  { ...router, ...privateRouter, settings: settingsRouter },
  { plugins: [new RequestLimitHandlerPlugin({ maxBodySize: 256 * 1024 })] },
);

export async function POST(request: Request) {
  if (unconfiguredPreview()) {
    return new Response(null, { status: 503 });
  }

  if (request.headers.get("origin") !== new URL(authUrl()).origin) {
    return new Response(null, { status: 403 });
  }

  const member = await identity();
  if (!member) {
    return new Response(null, { status: 401 });
  }

  const result = await handler.handle(request, {
    prefix: "/api/rpc",
    context: {
      who: Object.assign(member, { actor: "web:" + member.userId, scopes }),
    },
  });

  return result.matched ? result.response : new Response(null, { status: 404 });
}
