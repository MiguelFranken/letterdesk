import { identity } from "@/lib/session";
import { finish } from "@/lib/mcp/store";
export async function GET(req: Request) {
  const who = await identity();
  if (!who?.owner) return new Response(null, { status: 403 });
  const params = new URL(req.url).searchParams;
  let status = "failed";
  try {
    if (
      params.getAll("state").length === 1 &&
      params.getAll("code").length <= 1 &&
      params.getAll("iss").length <= 1 &&
      (await finish(
        who,
        params.get("state")!,
        params.get("code") ?? "",
        params.get("iss"),
        params.has("error"),
      ))
    )
      status = "connected";
  } catch {
    /* No OAuth error details in redirects. */
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: "/settings?mcp=" + status + "#integrations",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
    },
  });
}
