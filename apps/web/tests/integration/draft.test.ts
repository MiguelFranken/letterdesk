import { randomUUID } from "node:crypto";
import { expect, vi, test } from "vitest";
import { createTenant } from "./fixtures";
import { scoped } from "@/lib/db";
import { messages, notes } from "@/db/schema";
import { POST } from "@/app/api/draft/route";
const { identity, create, end } = vi.hoisted(() => ({
  identity: vi.fn<() => Promise<{ tenant: string } | null>>(),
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
    await tx.insert(messages).values([
      { ...mail, tenantId: tenant },
      { ...mail, tenantId: tenant, body: "Failed", status: "failed" },
    ]);
    await tx
      .insert(notes)
      .values({ tenantId: tenant, thread, body: "Secret", author: "Me" });
  });
  identity.mockResolvedValue({ tenant: other });
  expect((await ask(thread)).status).toBe(404);
  expect(create).not.toHaveBeenCalled();
  identity.mockResolvedValue({ tenant });
  create.mockResolvedValue({
    session: { end },
    delivery: {
      result: async () => ({ status: "completed", reply: "Draft text" }),
    },
  });
  expect(await (await ask(thread)).json()).toEqual({ reply: "Draft text" });
  expect(end).toHaveBeenCalledOnce();
  expect(JSON.parse(create.mock.calls[0][0].message).exchange).toEqual([
    { from: "customer", body: "First", subject: "Question" },
  ]);
  await scoped(tenant, (tx) =>
    tx.insert(messages).values({
      ...mail,
      body: "Latest",
      tenantId: tenant,
      created_at: new Date(Date.now() + 10000),
    }),
  );
  await ask(thread, { history: [{ request: "Draft", reply: "Draft text" }] });
  expect(JSON.parse(create.mock.calls[1][0].message).exchange.at(-1).body).toBe(
    "Latest",
  );
  create.mockRejectedValueOnce(Error("private failure"));
  expect((await ask(thread)).status).toBe(502);
});
