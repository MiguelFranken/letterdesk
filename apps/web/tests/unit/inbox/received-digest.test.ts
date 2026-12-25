import { expect, test } from "vitest";

import { receivedDigest } from "@/lib/inbox/received-digest";

test("settlement follows received IDs independently of their order", () => {
  expect(receivedDigest(["a", "c"])).toBe(receivedDigest(["c", "a"]));
  expect(receivedDigest(["a"])).not.toBe(receivedDigest(["a", "c"]));
});
