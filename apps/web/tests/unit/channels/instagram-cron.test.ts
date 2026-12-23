import { randomUUID } from "node:crypto";

import { expect, test, vi } from "vitest";

import { GET } from "@/app/api/cron/instagram/route";

const recover = vi.hoisted(() => vi.fn<(tenant: string) => Promise<string>>());
vi.mock("@/lib/channels/instagram-recovery", () => ({
  recoverInstagram: recover,
}));

vi.mock("@/lib/db", () => ({
  db: () => ({
    select: () => ({ from: () => [{ id: "first" }, { id: "second" }] }),
  }),
}));

function request(secret: string) {
  return new Request("https://example.org/api/cron/instagram", {
    headers: { authorization: "Bearer " + secret },
  });
}

test("unauthorized recovery cannot enumerate accounts or start imports", async () => {
  vi.stubEnv("CRON_SECRET", undefined);
  expect((await GET(request("undefined"))).status).toBe(401);
  vi.stubEnv("CRON_SECRET", randomUUID());
  expect((await GET(request(randomUUID()))).status).toBe(401);
  expect(recover).not.toHaveBeenCalled();
});

test("background recovery isolates failures and reports unsuccessful runs", async () => {
  const secret = randomUUID();
  vi.stubEnv("CRON_SECRET", secret);
  recover
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce("quiet");

  expect((await GET(request(secret))).status).toBe(503);
  expect(recover).toHaveBeenCalledWith("second");

  recover.mockResolvedValueOnce("graph10").mockResolvedValueOnce("idle");
  expect((await GET(request(secret))).status).toBe(503);
  recover.mockResolvedValueOnce("received").mockResolvedValueOnce("idle");
  expect((await GET(request(secret))).status).toBe(204);
});
