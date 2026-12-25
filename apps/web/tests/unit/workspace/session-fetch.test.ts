import { expect, test, vi } from "vitest";

import { sessionFetch } from "@/lib/workspace/session-fetch";

test.each([
  { status: 401, redirects: [["/login"]] },
  { status: 200, redirects: [] },
  { status: 403, redirects: [] },
  { status: 500, redirects: [] },
])("protected request returning $status", async ({ status, redirects }) => {
  const replace = vi.fn<(url: string) => void>();
  const response = new Response(null, { status });
  vi.stubGlobal("location", { replace });
  vi.stubGlobal("fetch", async () => response);

  expect(await sessionFetch("/api/draft", { method: "POST" })).toBe(response);
  expect(replace.mock.calls).toEqual(redirects);
});
