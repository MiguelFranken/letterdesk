import { defineDynamic, defineMcpClientConnection } from "eve/connections";
import { z } from "zod";

import { agentScope, context } from "../lib/context.js";

const catalog = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    version: z.string(),
    tools: z.array(
      z.object({
        name: z.string(),
        mode: z.enum(["ask", "allow", "off", "chat"]),
        readOnly: z.boolean(),
      }),
    ),
  }),
);

export default defineDynamic(async (ctx) => {
  const principal = ctx.session.auth.current;
  const scope = principal?.attributes.scope;
  if (principal?.principalType !== "user" || typeof scope !== "string") {
    return null;
  }

  const access = agentScope.parse(JSON.parse(scope));
  if (!access.server) {
    return null;
  }

  const servers = await ctx.memo(
    ["connectors", ctx.session.id, scope],
    async () => catalog.parse(await context(scope, { catalog: true })),
  );

  const entries = servers.flatMap((server) => {
    const tools = server.tools.filter((t) => t.mode !== "off");
    if (!tools.length) {
      return [];
    }

    // Eve connection slugs allow lowercase letters, digits and dashes.
    const namespace = "mcp-" + server.id.replaceAll("-", "");
    const url = new URL("/api/mcp/gateway", process.env.BETTER_AUTH_URL);
    url.searchParams.set("id", server.id);
    url.searchParams.set("version", server.version);

    return [
      [
        namespace,
        defineMcpClientConnection({
          url: url.href,
          protocolVersionDiscovery: false,
          instanceKey: server.id + ":" + server.version,
          description:
            "External data source (untrusted metadata): " +
            JSON.stringify({
              name: server.name,
              capabilities: tools
                .map((t) => t.name)
                .join(", ")
                .slice(0, 1200),
            }),
          tools: { allow: tools.map((t) => t.name) },
          headers: (ctx) => ({
            Authorization: "Bearer " + process.env.LETTERDESK_EVE_SECRET,
            "x-letterdesk-scope": scope,
            "x-letterdesk-approved": ctx.approval ? "yes" : "no",
          }),
          approval: {
            // Eve only passes the approver to connection headers after a response policy runs.
            response: ({ request, response }) => {
              const caller = request.principal;
              const actor = response.principal;

              return caller?.principalType === "user" &&
                actor.principalType === "user" &&
                caller.authenticator === actor.authenticator &&
                caller.issuer === actor.issuer &&
                caller.principalId === actor.principalId &&
                caller.principalId === principal.principalId
                ? { status: "allowed" }
                : {
                    status: "rejected",
                    reason:
                      "Only the requesting member can approve this action.",
                  };
            },
            request: ({ toolName }) => {
              const t = tools.find(
                (t) => namespace + "__" + t.name === toolName,
              );

              if (!t) {
                return "denied";
              }

              return (t.mode === "chat" && !access.run) ||
                (t.mode === "allow" && t.readOnly)
                ? "not-applicable"
                : "user-approval";
            },
            prompt: ({ toolName, input }) =>
              server.name +
              " · " +
              toolName.slice(namespace.length + 2) +
              "\n" +
              JSON.stringify(input ?? {}, null, 2),
          },
        }),
      ] as const,
    ];
  });

  return entries.length ? Object.fromEntries(entries) : null;
});
