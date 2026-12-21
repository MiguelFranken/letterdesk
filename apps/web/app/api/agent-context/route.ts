import { z } from "zod";
import { snapshot } from "@/lib/thread-context";
import { internal, scopeSchema } from "@/lib/mcp/internal";
import { list, member } from "@/lib/mcp/store";
import { scoped } from "@/lib/db";
export async function POST(req: Request) {
  if (!internal(req)) return new Response(null, { status: 401 });
  const body = await req.json();
  const raw = JSON.parse(body.scope);
  const headers = { "Cache-Control": "no-store" };
  if (
    raw.tenant === "demo" &&
    process.env.NODE_ENV === "development" &&
    !process.env.VERCEL &&
    process.env.LETTERDESK_DEMO_AGENT === "1"
  ) {
    return Response.json(
      await snapshot("demo", "demo", z.string().parse(raw.thread)),
      { headers },
    );
  }
  try {
    const who = scopeSchema.parse(raw);
    const m = await scoped(who.tenant, (tx) => member(tx, who));
    if (m.teamId !== who.team) throw Error();
    if (body.operation?.catalog) {
      const rows = await list(who);
      return Response.json(
        rows
          .filter((s) => who.server === "all" || s.id === who.server)
          .map(({ id, version, name, tools }) => ({
            id,
            version,
            name,
            tools,
          })),
        { headers },
      );
    }
    const data = await snapshot(who.tenant, who.team, who.thread);
    return Response.json(data, { headers, status: data ? 200 : 404 });
  } catch {
    return new Response(null, { status: 403 });
  }
}
