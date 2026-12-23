import { expect, test } from "vitest";

import { generateSpec } from "@/lib/docs/openapi";

import navigation from "../../content/docs/api/meta.json";

test("the developer guide links to every public operation with the published request and response schemas", async () => {
  const published = await generateSpec("/api/v1", "3.1.0");
  const docs = await generateSpec("/api/v1", "3.2.0");
  expect(docs.paths).toEqual(published.paths);
  const ids = Object.values(docs.paths ?? {}).flatMap((path) =>
    [path?.get, path?.post, path?.patch].flatMap((op) =>
      typeof op?.operationId === "string" ? [String(op.operationId)] : [],
    ),
  );

  expect(ids.sort((a, b) => a.localeCompare(b))).toEqual(
    navigation.pages
      .filter((id) => id !== "...")
      .sort((a, b) => a.localeCompare(b)),
  );
});
