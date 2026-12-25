import { finish } from "@/lib/mcp/store";
import { identity } from "@/lib/workspace/session";

export async function GET(req: Request) {
  const who = await identity();
  if (!who) {
    return new Response(null, {
      status: 303,
      headers: {
        location: "/login",
        "referrer-policy": "no-referrer",
        "cache-control": "no-store",
      },
    });
  }

  if (!who.owner) {
    return new Response(null, { status: 403 });
  }

  const params = new URL(req.url).searchParams;
  const state = params.get("state");
  let status = "failed";
  try {
    if (
      state !== null &&
      params.getAll("state").length === 1 &&
      params.getAll("code").length <= 1 &&
      params.getAll("iss").length <= 1 &&
      (await finish(who, state, params.has("error")))
    ) {
      status = "connected";
    }
  } catch {
    /* No OAuth error details in redirects. */
  }

  return new Response(null, {
    status: 303,
    headers: {
      location: "/settings/connectors?mcp=" + status,
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
    },
  });
}
