import { lookup, operation } from "@/lib/mcp/store";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { snapshot } from "@/lib/thread-context";

const scopeSchema = z.union([
  z.object({
    tenant: z.uuid(),
    team: z.uuid(),
    thread: z.uuid(),
    server: z.uuid().optional(),
  }),
  z.object({
    tenant: z.literal("demo"),
    team: z.literal("demo"),
    thread: z.string().max(32),
  }),
]);
export async function POST(req: Request) {
  const key = process.env.LETTERDESK_EVE_SECRET;
  const auth = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + key);
  if (
    !key ||
    key.length < 32 ||
    auth.length !== expected.length ||
    !timingSafeEqual(auth, expected)
  )
    return new Response(null, { status: 401 });
  const body = await req.json();
  const scope = scopeSchema.parse(JSON.parse(body.scope));
  const { tenant, team, thread } = scope;
  if (body.operation) {
    if (!("server" in scope) || !scope.server)
      return new Response(null, { status: 403 });
    try {
      return Response.json(
        await lookup(
          tenant,
          team,
          operation.parse({ server: scope.server, call: body.operation.call }),
        ),
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch {
      return new Response(null, { status: 502 });
    }
  }
  const data = await snapshot(tenant, team, thread);
  return Response.json(data, {
    status: data ? 200 : 404,
    headers: { "Cache-Control": "no-store" },
  });
}
