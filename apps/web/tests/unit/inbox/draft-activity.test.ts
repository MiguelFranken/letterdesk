import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import { DraftActivity } from "@/components/conversation/draft-activity";
import type { DraftProgress } from "@/lib/drafts/progress";

function render(status: DraftProgress["status"]) {
  return renderToStaticMarkup(
    createElement(DraftActivity, {
      progress: { source: "message", status, started: Date.now() },
      openAgent: vi.fn<() => void>(),
    }),
  );
}

test("draft progress is readable without animation and never looks like a sent message", () => {
  expect(render("queued")).toContain("Draft queued");
  const writing = render("running");
  expect(writing).toContain('role="status"');
  expect(writing).toContain("Agent is writing a draft");
  expect(writing.match(/motion-safe:animate-pulse/g)).toHaveLength(3);
  const failure = render("failed");
  expect(failure).toContain("Open Agent");
  expect(failure).not.toContain("animate-pulse");
});
