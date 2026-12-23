import { OpenAPIGenerator } from "@orpc/openapi";
import { ZodToJsonSchemaConverter } from "@orpc/zod";

import { contract } from "@letterdesk/api-contract";

const generator = new OpenAPIGenerator({
  converters: [new ZodToJsonSchemaConverter()],
});

export function generateSpec<V extends "3.1.0" | "3.2.0">(
  url: string,
  version: V,
) {
  return generator.generate(contract, {
    version,
    base: {
      info: {
        title: "Letterdesk",
        version: "1.0.0",
        description:
          "Create a scoped key in Settings → Developer access. Supply a UUID requestId for drafts and replies. Retry only with identical input. Follow nextCursor with the same filters. 120 calls per minute per key.",
      },
      servers: [{ url }],
      components: {
        securitySchemes: { bearer: { type: "http", scheme: "bearer" } },
      },
      security: [{ bearer: [] }],
    },
  });
}
