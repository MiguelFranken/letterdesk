import { z } from "zod";

import { internal, scopeSchema } from "@/lib/mcp/internal";
import { invoke } from "@/lib/mcp/store";

export const maxDuration = 60;

// Stateless Streamable HTTP boundary. Eve never receives a provider credential.
export async function POST(req: Request) {
  if (!internal(req)) {
    return new Response(null, { status: 401 });
  }

  const headers = { "Cache-Control": "no-store" };
  let id: unknown = null;
  try {
    const who = scopeSchema.parse(
      JSON.parse(req.headers.get("x-letterdesk-scope") ?? "null"),
    );

    const params = new URL(req.url).searchParams;
    const server = z.uuid().parse(params.get("id"));
    const version = z.uuid().parse(params.get("version"));
    if (who.server !== "all" && who.server !== server) {
      throw Error();
    }

    const rpc = z
      .object({
        id: z.unknown().optional(),
        method: z.unknown().optional(),
        params: z.looseObject({}).optional(),
      })
      .parse(await req.json());

    id = rpc.id;
    if (id === undefined) {
      return new Response(null, { status: 202 });
    }

    const reply = (result: unknown) =>
      Response.json({ jsonrpc: "2.0", id, result }, { headers });

    if (rpc.method === "initialize") {
      return reply({
        protocolVersion: "2025-11-25",
        capabilities: { tools: {} },
        serverInfo: { name: "Letterdesk", version: "1" },
      });
    }

    if (rpc.method !== "tools/list" && rpc.method !== "tools/call") {
      return Response.json(
        {
          jsonrpc: "2.0",
          id,
          error: { code: -32_601, message: "Unknown method" },
        },
        { headers },
      );
    }

    const call =
      rpc.method === "tools/call"
        ? {
            name: z.string().max(128).parse(rpc.params?.name),
            args: z
              .record(z.string(), z.unknown())
              .parse(rpc.params?.arguments ?? {}),
            approved: req.headers.get("x-letterdesk-approved") === "yes",
          }
        : undefined;

    const result = await invoke(
      who,
      server,
      version,
      call,
      who.run ? { ...who, run: who.run } : undefined,
    );

    if (!result) {
      throw Error();
    }

    return reply(
      call
        ? { content: [{ type: "text", text: result.output }] }
        : { tools: result.tools },
    );
  } catch {
    return Response.json(
      {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32_001,
          message:
            "Connector unavailable. Ask a workspace owner to test or reconnect it.",
        },
      },
      { headers },
    );
  }
}
