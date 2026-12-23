import type * as originalModule from "node:dns";

import { expect, vi, it } from "vitest";

import { checkDestination, remoteFetch } from "@/lib/mcp/network";

const mixed = [
  { address: "1.1.1.1", family: 4 },
  { address: "127.0.0.1", family: 4 },
];

vi.mock("node:dns/promises", () => ({
  lookup: async (host: string) =>
    host === "safe.example.org" ? mixed.slice(0, 1) : mixed,
}));

vi.mock("node:dns", async (orig) => ({
  ...(await orig<typeof originalModule>()),
  lookup: (
    _host: string,
    _opts: unknown,
    callback: (err: null, a: unknown) => void,
  ) => callback(null, mixed),
}));

it("rejects mixed DNS answers at preflight and on a rebound socket lookup", async () => {
  await expect(
    checkDestination("https://mixed.example.org/mcp"),
  ).rejects.toThrow("Non-public");

  const url = await checkDestination("https://safe.example.org/mcp");
  await expect(remoteFetch(url)).rejects.toMatchObject({
    cause: { message: "Non-public address" },
  });
});
