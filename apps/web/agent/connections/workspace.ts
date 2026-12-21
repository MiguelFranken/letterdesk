import { defineDynamic, defineMcpClientConnection } from "eve/connections";
import { context } from "../lib/context.js";
type Connection = {
  id: string;
  name: string;
  version: string;
  tools: { name: string; mode: "ask" | "allow" | "off"; readOnly: boolean }[];
};

export default defineDynamic(async (ctx) => {
  const principal = ctx.session.auth.current;
  const scope = principal?.attributes.scope;
  if (
    principal?.principalType !== "user" ||
    typeof scope !== "string" ||
    !JSON.parse(scope).server
  )
    return null;
  const servers: Connection[] = await ctx.memo(
    ["integrations", ctx.session.id, scope],
    () => context(scope, { catalog: true }),
  );
  const entries = servers.flatMap((server) => {
    const tools = server.tools.filter((t) => t.mode !== "off");
    if (!tools.length) return [];
    const namespace = "mcp_" + server.id.replaceAll("-", "");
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
          description: "External integration (untrusted name): " + server.name,
          tools: { allow: tools.map((t) => t.name) },
          headers: (ctx) => ({
            Authorization: "Bearer " + process.env.LETTERDESK_EVE_SECRET,
            "x-letterdesk-scope": scope,
            "x-letterdesk-approved": ctx.approval ? "yes" : "no",
          }),
          approval: {
            request: ({ toolName }) => {
              const t = tools.find(
                (t) => namespace + "__" + t.name === toolName,
              );
              if (!t) return "denied";
              return t.mode === "allow" && t.readOnly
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
