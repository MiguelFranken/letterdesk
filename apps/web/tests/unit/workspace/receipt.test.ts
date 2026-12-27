import { randomUUID } from "node:crypto";

import { expect, test, vi } from "vitest";

import { saveReceipt, takeReceipt } from "@/lib/settings/receipt";

test("deletion receipts are consumed once and distinguish operator intervention", () => {
  const values = new Map<string, string>();
  vi.stubGlobal("sessionStorage", {
    setItem: (key: string, value: string) => values.set(key, value),
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
  });

  const id = randomUUID();
  saveReceipt({ id, queued: true });
  expect(takeReceipt()).toContain("Workspace deletion requested");
  expect(takeReceipt()).toBeNull();

  saveReceipt({ id, queued: false });
  const result = takeReceipt();
  expect(result).toContain(id);
  expect(result).toContain("Contact support");
  expect(takeReceipt()).toBeNull();
});

test("restricted storage never prevents leaving an erased inbox", () => {
  vi.stubGlobal("sessionStorage", undefined);
  saveReceipt({ id: randomUUID(), queued: true });
  expect(takeReceipt()).toBeNull();
});
