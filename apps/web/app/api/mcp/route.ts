import {
  McpServer,
  WebStandardStreamableHTTPServerTransport,
} from "@modelcontextprotocol/server";
import { McpRegistrar } from "@orpc/mcp";

import { authenticate, resource } from "@/lib/api/access";
import { router } from "@/lib/api/router";

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(resource()).origin) {
    return new Response(null, { status: 403 });
  }

  const who = await authenticate(request, true);
  if (!who) {
    return new Response(null, {
      status: 401,
      headers: {
        "WWW-Authenticate":
          'Bearer resource_metadata="' +
          new URL("/.well-known/oauth-protected-resource/api/mcp", resource())
            .href +
          '"',
      },
    });
  }

  const server = new McpServer({ name: "Letterdesk", version: "1.0.0" });
  const registrar = new McpRegistrar(
    {
      list_threads: router.threads.list,
      get_thread: router.threads.get,
      list_messages: router.messages.list,
      create_draft: router.drafts.create,
    },
    {
      filter: (_, path) =>
        who.scopes.includes(
          path[0] === "create_draft"
            ? "drafts:write"
            : path[0] === "list_messages"
              ? "messages:read"
              : "threads:read",
        ),
    },
  );

  await registrar.register(server, { context: { who } });
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  await server.connect(transport);
  try {
    return await transport.handleRequest(request);
  } finally {
    await server.close();
  }
}
