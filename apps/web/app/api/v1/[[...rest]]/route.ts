import { SmartCoercionHandlerPlugin } from "@orpc/json-schema";
import { OpenAPIHandler } from "@orpc/openapi/fetch";
import { OpenAPIReferenceHandlerPlugin } from "@orpc/openapi/plugins";
import { RequestLimitHandlerPlugin } from "@orpc/server/plugins";
import { ZodToJsonSchemaConverter } from "@orpc/zod";

import { authenticate } from "@/lib/api/access";
import { apiOrigin } from "@/lib/api/origin";
import { router } from "@/lib/api/router";
import { generateSpec } from "@/lib/docs/openapi";

const converters = [new ZodToJsonSchemaConverter()];

const prefix = "/api/v1";
const handler = new OpenAPIHandler(router, {
  plugins: [
    new RequestLimitHandlerPlugin({ maxBodySize: 256 * 1024 }),
    new SmartCoercionHandlerPlugin({ converters }),
    new OpenAPIReferenceHandlerPlugin({
      docsPath: "/docs",
      specPath: "/openapi.json",
      spec: () => generateSpec(new URL(prefix, apiOrigin()).href, "3.1.0"),
    }),
  ],
});

async function handle(request: Request) {
  const path = new URL(request.url).pathname;
  const docs =
    request.method === "GET" &&
    [prefix + "/docs", prefix + "/openapi.json"].includes(path);

  const who = docs ? null : await authenticate(request);
  if (!who && !docs) {
    return Response.json(
      { code: "UNAUTHORIZED" },
      { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
    );
  }

  const result = await handler.handle(request, {
    prefix,
    context: {
      who: who ?? { actor: "anonymous", scopes: [], tenant: "", team: "" },
    },
  });

  if (!result.matched) {
    return new Response(null, { status: 404 });
  }

  result.response.headers.set("Cache-Control", "private, no-store");
  if (result.response.status === 429) {
    result.response.headers.set("Retry-After", "60");
  }

  return result.response;
}

export { handle as GET, handle as POST, handle as PATCH };
