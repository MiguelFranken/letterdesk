import { identity } from "@/lib/session";
import { finish } from "@/lib/mcp/store";
export async function GET(req: Request) {
  const who = await identity();
  if (!who?.owner) return new Response(null, { status: 403 });
  const params = new URL(req.url).searchParams;
  let status = "failed";
  try {
    await finish(
      who.tenant,
      who.userId,
      params.get("state") ?? "",
      params.get("code") ?? "",
      params.get("iss"),
    );
    status = "connected";
  } catch {
    /* Never return OAuth payloads in errors. */
  }
  return new Response(null, {
    status: 303,
    headers: {
      location: "/settings?mcp=" + status + "#agent",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
    },
  });
}
