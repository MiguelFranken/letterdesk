import { expect, test } from "vitest";

import {
  parent,
  preview,
  previewExpiry,
  project,
  validateExpiry,
} from "@letterdesk/database/preview";

const now = Date.parse("2026-12-31T23:59:59.999Z");
const branch = preview.parse({
  id: "br-preview",
  name: "preview-pr-123",
  project_id: project,
  default: false,
  init_source: "parent-schema",
  created_at: new Date(now).toISOString(),
  expires_at: previewExpiry(now),
});

test("preview creation rounds down and reuse does not extend the expiry", () => {
  expect(branch.expires_at).toBe("2027-01-01T23:59:59.000Z");
  validateExpiry(branch, now + 60_000);

  expect(() =>
    validateExpiry(
      { ...branch, expires_at: previewExpiry(now + 60_000) },
      now + 60_000,
    ),
  ).toThrow("Invalid Neon preview expiry");
});

test("reject missing, expired or unbounded lifetimes while retaining the cleanup ID", () => {
  for (const expires_at of [
    undefined,
    null,
    "invalid",
    new Date(now).toISOString(),
  ]) {
    const invalid = preview.parse({ ...branch, expires_at });
    expect(invalid.id).toBe(branch.id);
    expect(() => validateExpiry(invalid, now)).toThrow(
      "Invalid Neon preview expiry",
    );
  }
});

test("preview maintenance excludes production, unrelated projects and data copies", () => {
  for (const values of [
    { id: parent },
    { name: "main" },
    { default: true },
    { init_source: "parent-data" },
    { project_id: "another-project" },
    { parent_id: "br-unrelated" },
  ]) {
    expect(preview.safeParse({ ...branch, ...values }).success).toBe(false);
  }
});
