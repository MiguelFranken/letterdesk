import { randomUUID } from "node:crypto";
import { expect, vi, test } from "vitest";
import { createTenant } from "./fixtures";
import { scoped } from "@/lib/db";
import { POST as context } from "@/app/api/agent-context/route";
import { messages, notes, teams, agentProfiles } from "@/db/schema";
import { POST } from "@/app/api/draft/route";
const { identity, create, end } = vi.hoisted(() => ({
  identity: vi.fn<() => Promise<{ tenant: string; team: string } | null>>(),
  create: vi.fn<(input: { message: string }) => Promise<unknown>>(),
  end: vi.fn<() => Promise<void>>(async () => {}),
}));
vi.mock("@/lib/session", () => ({ identity }));
vi.mock("eve/client", () => ({
  Client: class {
    sessions = { create };
  },
}));
const origin = "https://example.org";
function ask(thread: string, extra = {}, source = origin) {
  return POST(
    new Request(origin + "/api/draft", {
      method: "POST",
      headers: { origin: source, "content-type": "application/json" },
      body: JSON.stringify({
        thread,
        demo: false,
        history: [],
        request: "Draft",
        ...extra,
      }),
    }),
  );
}
test("drafts use fresh public mail from one workspace, without notes or failed messages", async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("LETTERDESK_EVE_SECRET", randomUUID());
  const team = randomUUID();
  const tenant = await createTenant(),
    other = await createTenant(),
    thread = randomUUID();
  expect((await ask(thread, {}, "https://other.example.org")).status).toBe(403);
  expect((await ask(thread, { exchange: [] })).status).toBe(400);
  expect((await ask(thread, { demo: true })).status).toBe(403);
  expect((await ask(thread)).status).toBe(401);
  const mail = {
    thread,
    subject: "Question",
    sender: "a@example.org",
    recipient: "b@example.org",
    body: "First",
    status: "received" as const,
  };
  await scoped(tenant, async (tx) => {
    await tx.insert(teams).values({ tenantId: tenant, id: team, name: "Desk" });
    await tx.insert(agentProfiles).values({
      tenantId: tenant,
      teamId: team,
      facts: "Closed Monday",
      voice: "Friendly",
    });
    await tx.insert(messages).values([
      { ...mail, tenantId: tenant },
      { ...mail, tenantId: tenant, body: "Failed", status: "failed" },
    ]);
    await tx
      .insert(notes)
      .values({ tenantId: tenant, thread, body: "Secret", author: "Me" });
  });
  identity.mockResolvedValue({ tenant: other, team });
  expect((await ask(thread)).status).toBe(404);
  expect(create).not.toHaveBeenCalled();
  identity.mockResolvedValue({ tenant, team });
  create.mockResolvedValue({
    session: { end },
    delivery: {
      result: async () => ({ status: "completed", reply: "Draft text" }),
    },
  });
  expect(await (await ask(thread)).json()).toEqual({ reply: "Draft text" });
  expect(end).toHaveBeenCalledOnce();
  expect(create.mock.calls[0][0].message).not.toContain("First");
  const load = async (key = process.env.LETTERDESK_EVE_SECRET) =>
    context(
      new Request(origin + "/api/agent-context", {
        method: "POST",
        headers: { authorization: "Bearer " + key },
        body: JSON.stringify({
          scope: JSON.stringify({ tenant, team, thread }),
        }),
      }),
    );
  expect((await load("bad")).status).toBe(401);
  const result = await (await load()).json();
  expect(result.exchange).toMatchObject([
    { from: "customer", body: "First", subject: "Question" },
  ]);
  expect(result.profile).toEqual({ facts: "Closed Monday", voice: "Friendly" });
  await scoped(tenant, (tx) =>
    tx.insert(messages).values({
      ...mail,
      body: "Latest",
      tenantId: tenant,
      created_at: new Date(Date.now() + 10000),
    }),
  );
  await ask(thread, { history: [{ request: "Draft", reply: "Draft text" }] });
  expect((await (await load()).json()).exchange.at(-1).body).toBe("Latest");
  create.mockRejectedValueOnce(Error("private failure"));
  expect((await ask(thread)).status).toBe(502);
});
