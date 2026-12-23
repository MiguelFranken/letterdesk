import { loader } from "fumadocs-core/source";
import { defineDocs } from "fumadocs-mdx/macro";
import type { Document } from "fumadocs-openapi";
import { createOpenAPI } from "fumadocs-openapi/server";

import { generateSpec } from "./openapi";
import { docsRoute } from "./routes";

const docs = defineDocs({ dir: "content/docs" });
const api = createOpenAPI({
  input: {
    letterdesk: async () => {
      const spec = await generateSpec("/api/v1", "3.2.0");

      // oRPC permits empty server-variable enums. This spec declares no server variables.
      return spec as Document;
    },
  },
});

export const source = loader(
  {
    docs: docs.toFumadocsSource(),
    openapi: await api.staticSource({ baseDir: "api", meta: false }),
  },
  { baseUrl: docsRoute, plugins: [api.loaderPlugin()] },
);
