import { z } from "zod";

import { snapshot } from "@/lib/agent/context";
import { scoped } from "@/lib/db";
import { checkDraftAccess } from "@/lib/drafts/scope";
import { internal, scopeSchema } from "@/lib/mcp/internal";
import { list, member } from "@/lib/mcp/store";

export async function POST(req: Request) {
  if (!internal(req)) {
    return new Response(null, { status: 401 });
  }

  try {
    const body = z
      .object({
        scope: z.string(),
        operation: z.object({ catalog: z.boolean().optional() }).optional(),
      })
      .parse(await req.json());

    const raw = z
      .looseObject({ tenant: z.string() })
      .parse(JSON.parse(body.scope));

    const headers = { "Cache-Control": "no-store" };
    if (
      raw.tenant === "demo" &&
      process.env.NODE_ENV === "development" &&
      !process.env.VERCEL &&
      process.env.LETTERDESK_DEMO_AGENT === "1"
    ) {
      return Response.json(
        await snapshot("demo", "demo", z.string().nullable().parse(raw.thread)),
        { headers },
      );
    }

    const who = scopeSchema.parse(raw);
    const settings = await scoped(who.tenant, async (tx) => {
      if (who.run) {
        return checkDraftAccess(tx, { ...who, run: who.run });
      }

      if ((await member(tx, who)).teamId !== who.team) {
        throw Error();
      }
    });

    if (body.operation?.catalog) {
      const rows = await list(who);

      return Response.json(
        rows
          .filter((s) => !settings || settings.connectorIds.includes(s.id))
          .filter((s) => who.server === "all" || s.id === who.server)
          .map(({ id, version, name, tools }) => ({
            id,
            version,
            name,
            tools: settings
              ? tools.filter((t) => t.mode === "allow" && t.readOnly)
              : tools,
          })),
        { headers },
      );
    }

    const data = await snapshot(who.tenant, who.team, who.thread, !!settings);

    return Response.json(data, { headers, status: data ? 200 : 404 });
  } catch {
    return new Response(null, { status: 403 });
  }
}
