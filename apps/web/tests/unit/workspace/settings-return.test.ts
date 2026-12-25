import { expect, test, vi } from "vitest";

import { consumeReturn } from "@/lib/settings/return";

test("only the returning session opens its modal and the hint is consumed once", () => {
  const page = { cookie: "other=ignored; current=instagram.connected" };
  vi.stubGlobal("document", page);
  expect(consumeReturn("different")).toBeUndefined();
  expect(consumeReturn("current")).toEqual({
    section: "channels",
    channel: "instagram",
    status: "connected",
  });

  expect(page.cookie).toContain("Max-Age=0");
  expect(consumeReturn("current")).toBeUndefined();

  page.cookie = "current=mcp.failed";
  expect(consumeReturn("current")).toEqual({
    section: "connectors",
    status: "failed",
  });

  page.cookie = "current=channels";
  expect(consumeReturn("current")).toEqual({ section: "channels" });
  page.cookie = "current=memory";
  expect(consumeReturn("current")).toEqual({ section: "memory" });
  page.cookie = "current=unknown";
  expect(consumeReturn("current")).toBeUndefined();
});
