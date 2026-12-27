import { randomUUID } from "node:crypto";

import { expect, test, vi } from "vitest";

import { teamMemory } from "@/actions/settings/memory";
import { learn, guidance } from "@/lib/agent/memory";
import { scoped } from "@/lib/db";
import { messages, teams } from "@letterdesk/database/schema";

import { createTenant, addMember } from "../support/fixtures";

const mocks = vi.hoisted(() => ({
  identity: vi.fn<() => Awaited<ReturnType<typeof addMember>>>(),
  get: vi.fn<() => Promise<unknown>>(),
  put: vi.fn<(path: string, body: string) => Promise<{ etag: string }>>(),
  generate: vi.fn<(input: { prompt: string }) => Promise<unknown>>(),
}));

vi.mock("@/lib/workspace/session", () => ({ requireIdentity: mocks.identity }));
vi.mock("@vercel/blob", () => ({ get: mocks.get, put: mocks.put }));
vi.mock("ai", () => ({
  generateText: mocks.generate,
  Output: { object: () => ({}) },
}));

test("memory is owner-managed, team scoped and protected against stale edits", async () => {
  const tenant = await createTenant();
  const team = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(teams).values({ tenantId: tenant, id: team, name: "Memory" }),
  );

  const who = await addMember(tenant, team, randomUUID(), true);
  mocks.identity
    .mockResolvedValueOnce({ ...who, owner: false })
    .mockResolvedValue(who);

  await expect(teamMemory(team)).rejects.toThrow("Forbidden");
  await expect(teamMemory(randomUUID())).rejects.toThrow("Forbidden");
  expect(await teamMemory(team)).toBeNull();
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "mock");
  mocks.get.mockResolvedValue(null);
  expect(await teamMemory(team)).toEqual({ text: "", revision: "" });
  mocks.put.mockResolvedValue({ etag: "one" });
  expect(await teamMemory(team, { text: "Concise", revision: "" })).toEqual({
    text: "Concise",
    revision: "one",
  });

  expect(mocks.put).toHaveBeenCalledWith(
    `memory/v1/${tenant}/${team}.json`,
    expect.any(String),
    expect.objectContaining({ access: "private", allowOverwrite: false }),
  );

  mocks.get.mockResolvedValue({
    statusCode: 200,
    stream: JSON.stringify({ text: "Concise", recent: [] }),
    blob: { etag: "one" },
  });

  await expect(teamMemory(team, { text: "", revision: "" })).rejects.toThrow(
    "changed",
  );

  expect(await guidance(tenant, team)).toBe("Concise");
  await teamMemory(team, { text: "", revision: "one" });
  expect(mocks.put).toHaveBeenLastCalledWith(
    expect.any(String),
    JSON.stringify({ text: "", recent: [] }),
    expect.objectContaining({ ifMatch: "one" }),
  );

  mocks.get.mockRejectedValue(Error());
  expect(await guidance(tenant, team)).toBeUndefined();
});

test("compare human changes, skip unchanged replies, contact details and repeated deliveries", async () => {
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", "mock");
  const tenant = await createTenant();
  const team = randomUUID();
  const id = randomUUID();
  await scoped(tenant, (tx) =>
    tx.insert(messages).values({
      tenantId: tenant,
      id,
      thread: randomUUID(),
      sender: "team@example.org",
      recipient: "recipient@example.org",
      subject: "Reply",
      body: "Hi",
      status: "sent",
    }),
  );

  mocks.get.mockResolvedValue(null);
  await learn(tenant, team, id, "Hi", "Hi");
  expect(mocks.generate).not.toHaveBeenCalled();
  mocks.generate
    .mockResolvedValueOnce({ output: { lesson: "Email joe@example.org" } })
    .mockResolvedValue({ output: { lesson: "Tone: informal" } });

  await learn(tenant, team, id, "Hi");
  expect(mocks.put).not.toHaveBeenCalled();
  mocks.put.mockResolvedValue({ etag: "one" });
  await learn(tenant, team, id, "Hi", "Dear");
  expect(mocks.generate.mock.calls[1][0]).toMatchObject({
    providerOptions: {
      gateway: { transcripts: false },
      openai: { store: false },
    },
  });

  expect(JSON.parse(mocks.generate.mock.calls[1][0].prompt)).toMatchObject({
    sent: "Hi",
    draft: "Dear",
  });

  const stored = mocks.put.mock.calls[0][1];
  expect(JSON.parse(stored)).toEqual({
    text: "- Tone: informal",
    recent: [id],
  });

  mocks.get.mockResolvedValue({
    statusCode: 200,
    stream: stored,
    blob: { etag: "one" },
  });

  await learn(tenant, team, id, "Hi", "Dear");
  expect(mocks.generate).toHaveBeenCalledTimes(2);
});
