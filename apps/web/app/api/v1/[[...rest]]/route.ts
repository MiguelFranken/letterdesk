import { apiOrigin } from "@/lib/api/origin";
import { RequestLimitHandlerPlugin } from "@orpc/server/plugins";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIGenerator } from "@orpc/openapi";
import { OpenAPIReferenceHandlerPlugin } from "@orpc/openapi/plugins";
import { SmartCoercionHandlerPlugin } from "@orpc/json-schema";
import { ZodToJsonSchemaConverter } from "@orpc/zod";
import { router } from "@/lib/api/router";
import { authenticate } from "@/lib/api/access";
const converters = [new ZodToJsonSchemaConverter()];
const generator = new OpenAPIGenerator({ converters });
const prefix = "/api/v1";
const handler = new OpenAPIHandler(router, {
  plugins: [
    new RequestLimitHandlerPlugin({ maxBodySize: 256 * 1024 }),
    new SmartCoercionHandlerPlugin({ converters }),
    new OpenAPIReferenceHandlerPlugin({
      docsPath: "/docs",
      specPath: "/openapi.json",
      spec: () =>
        generator.generate(router, {
          version: "3.1.0",
          base: {
            info: {
              title: "Letterdesk",
              version: "1.0.0",
              description:
                "Create a scoped key in Settings → Developer access. Supply a UUID requestId for drafts and replies. Retry only with identical input. Follow nextCursor with the same filters. 120 calls per minute per key.",
            },
            servers: [{ url: new URL(prefix, apiOrigin()).href }],
            components: {
              securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
            },
            security: [{ bearer: [] }],
          },
        }),
    }),
  ],
});
async function handle(request: Request) {
  const path = new URL(request.url).pathname;
  const docs =
    request.method === "GET" &&
    [prefix + "/docs", prefix + "/openapi.json"].includes(path);
  const who = docs ? null : await authenticate(request);
  if (!who && !docs)
    return Response.json(
      { code: "UNAUTHORIZED" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  const result = await handler.handle(request, {
    prefix,
    context: {
      who: who ?? { actor: "anonymous", scopes: [], tenant: "", team: "" },
    },
  });
  if (!result.matched) return new Response(null, { status: 404 });
  result.response.headers.set("Cache-Control", "private, no-store");
  if (result.response.status === 429)
    result.response.headers.set("Retry-After", "60");
  return result.response;
}
export { handle as GET, handle as POST, handle as PATCH };
