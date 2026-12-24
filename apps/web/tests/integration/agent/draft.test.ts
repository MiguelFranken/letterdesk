import { randomUUID } from "node:crypto";

import { expect, vi, test } from "vitest";
import { z } from "zod";

import { POST as context } from "@/app/api/agent-context/route";
import { POST } from "@/app/api/draft/route";
import type { Step } from "@/lib/agent/stream";
import {
  draftStream,
  readDraft,
  summaryRequest,
  timelineStream,
} from "@/lib/agent/stream";
import { scoped } from "@/lib/db";
import {
  messages,
  notes,
  teams,
  agentProfiles,
} from "@letterdesk/database/schema";

import { addMember, createTenant } from "../support/fixtures";

const { identity, create, end, attach, scopes } = vi.hoisted(() => ({
  scopes: vi.fn<(scope: unknown) => void>(),
  attach: vi.fn<(id: string) => unknown>(),
  identity: vi.fn<() => Promise<{ tenant: string; team: string } | null>>(),
  create: vi.fn<(input: { message: string }) => Promise<unknown>>(),
  end: vi.fn<() => Promise<void>>(async () => {}),
}));

vi.mock("@/lib/workspace/session", () => ({ identity }));
vi.mock("eve/client", () => ({
  Client: class {
    constructor({ headers }: { headers: Record<string, string> }) {
      scopes(JSON.parse(headers["x-letterdesk-scope"]));
    }
    sessions = { create, attach };
  },
}));

function render(text: string) {
  return [
    {
      type: "call.requested",
      data: {
        callId: "ui",
        capability: { name: "render_ui", kind: "tool" },
        input: { type: "Reply", props: { text } },
      },
    },
    {
      type: "call.settled",
      data: { callId: "ui", outcome: "completed", output: { rendered: true } },
    },
  ];
}

const origin = "https://example.org";

function ask(
  thread: string,
  extra = {},
  source = origin,
  accept = "application/json",
) {
  return POST(
    new Request(origin + "/api/draft", {
      method: "POST",
      headers: { accept, origin: source, "content-type": "application/json" },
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
  const tenant = await createTenant();
  const other = await createTenant();
  const thread = randomUUID();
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
  const owner = await addMember(tenant, team, randomUUID(), true);
  identity.mockResolvedValue(owner);
  create.mockResolvedValue({
    session: { end },
    delivery: {
      stream: () => [],
      result: async () => ({ status: "completed", reply: "Draft text" }),
    },
  });

  expect(await (await ask(thread)).json()).toEqual({ reply: "Draft text" });
  expect(end).toHaveBeenCalledOnce();
  expect(create.mock.calls[0][0].message).not.toContain("First");
  expect(scopes).toHaveBeenLastCalledWith(
    expect.objectContaining({ hasDraft: false }),
  );

  const currentDraft = "Edited by operator ".repeat(400);
  create.mockResolvedValueOnce({
    session: { end },
    delivery: {
      stream: () => render("Hello there!"),
      result: async () => ({
        status: "completed",
      }),
    },
  });

  expect(await (await ask(thread, { currentDraft })).json()).toEqual({
    kind: "reply",
    ready: true,
    reply: "Hello there!",
  });

  expect(scopes).toHaveBeenLastCalledWith(
    expect.objectContaining({ hasDraft: true }),
  );

  expect(JSON.parse(create.mock.calls[1][0].message)).toEqual({
    request: "Draft",

    currentDraft,
  });

  expect((await ask(thread, { currentDraft: "x".repeat(30_001) })).status).toBe(
    400,
  );

  const first = Promise.withResolvers<string>();
  const gate = Promise.withResolvers<void>();
  create.mockResolvedValueOnce({
    session: { end },
    delivery: {
      async *stream() {
        yield {
          type: "content.delta",
          data: { kind: "reasoning", partId: "r", delta: "private" },
        };

        yield {
          type: "content.delta",
          data: { kind: "text", partId: "intro", delta: "Checking..." },
        };

        yield {
          type: "content.delta",
          data: { kind: "reasoning", partId: "next", delta: "hidden" },
        };

        yield {
          type: "call.requested",
          data: {
            callId: "tool",
            capability: {
              kind: "tool",
              name: "mcp-" + "a".repeat(32) + "__lookup",
            },
            input: { token: "secret" },
          },
        };

        yield { type: "call.started", data: { callId: "tool" } };
        yield {
          type: "call.settled",
          data: { callId: "tool", outcome: "completed", output: "secret" },
        };

        yield {
          type: "call.input",
          data: { name: "lookup", callId: "private", delta: "secret" },
        };

        yield {
          type: "call.input",
          data: { name: "render_ui", callId: "ui", delta: '{"type":"Reply",' },
        };

        yield {
          type: "call.input",
          data: { callId: "ui", delta: '"props":{"text":"Hello' },
        };

        await gate.promise;
        yield {
          type: "call.input",
          data: { callId: "ui", delta: ' world"}}' },
        };

        yield* render("Hello world");
        yield {
          type: "content.delta",
          data: { partId: "r", delta: "private" },
        };
      },
      result: async () => ({
        status: "completed",
      }),
    },
  });

  let steps: Array<Step> = [];
  const chunks: Array<string> = [];
  const streamed = readDraft(
    await ask(thread, {}, origin, timelineStream),
    (chunk) => {
      chunks.push(chunk.text);
      if (chunk.text === "Hello") {
        first.resolve(chunk.kind);
      }
    },
    (snapshot) => {
      steps = snapshot;
    },
  );

  expect(await first.promise).toBe("reply");
  expect(steps).toEqual([
    { activity: "thinking" },
    { activity: "text", id: "text:intro", text: "Checking..." },
    { activity: "thinking" },
    {
      activity: "tool",
      callId: "tool",
      label: "MCP · lookup",
      state: "completed",
    },
    { activity: "card" },
  ]);

  gate.resolve();
  expect(await streamed).toEqual({
    reply: "Hello world",
    kind: "reply",
    ready: true,
  });

  expect(chunks).toEqual(["Checking...", "", "Hello", "Hello world"]);
  const load = async (
    key = process.env.LETTERDESK_EVE_SECRET,
    conversation: string | null = thread,
  ) =>
    context(
      new Request(origin + "/api/agent-context", {
        method: "POST",
        headers: { authorization: "Bearer " + key },
        body: JSON.stringify({
          scope: JSON.stringify({
            tenant,
            team,
            thread: conversation,
            userId: owner.userId,
            expires: Date.now() + 10_000,
          }),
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
      created_at: new Date(Date.now() + 10_000),
    }),
  );

  await ask(thread, { history: [{ request: "Draft", reply: "Draft text" }] });
  const refreshed = z
    .object({
      exchange: z.array(z.object({ body: z.string() })),
    })
    .parse(await (await load()).json());

  expect(refreshed.exchange.at(-1)?.body).toBe("Latest");

  expect((await ask(thread, { thread: null, server: "all" })).status).toBe(200);
  expect(scopes).toHaveBeenLastCalledWith(
    expect.objectContaining({ thread: null, hasDraft: false }),
  );

  expect(await (await load(undefined, null)).json()).toMatchObject({
    profile: result.profile,
    exchange: [],
  });

  create.mockRejectedValueOnce(Error("private failure"));
  expect((await ask(thread)).status).toBe(502);
});

test("summary uses a scoped idle Eve session and follow-ups keep Eve history", async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("LETTERDESK_EVE_SECRET", randomUUID());
  const tenant = await createTenant();
  const team = randomUUID();
  const thread = randomUUID();
  await scoped(tenant, async (tx) => {
    await tx.insert(teams).values({ tenantId: tenant, id: team, name: "Desk" });
    await tx.insert(messages).values({
      tenantId: tenant,
      thread,
      subject: "Voucher",
      sender: "customer@example.org",
      recipient: "desk@example.org",
      body: "How long is it valid?",
      status: "received",
    });
  });

  const member = await addMember(tenant, team, randomUUID());
  const other = await addMember(tenant, team, randomUUID());
  identity.mockResolvedValue(member);
  create.mockResolvedValueOnce({ session: { id: "idle" } });
  const response = await ask(thread, {
    prewarm: true,
    hasDraft: false,
    server: "all",
    history: undefined,
    request: undefined,
  });

  expect(response.status).toBe(200);
  expect(create.mock.calls[0][0]).not.toHaveProperty("message");
  const { prepared } = z
    .object({ prepared: z.string() })
    .parse(await response.json());

  const delivery = {
    stream: () => [],
    result: async () => ({ status: "completed", reply: "Voucher question" }),
  };

  const send = vi.fn<(message: string, options: unknown) => Promise<unknown>>(
    async () => delivery,
  );

  attach.mockReturnValue({ send, end });
  const input = { prepared, server: "all", request: summaryRequest };
  const summary = await ask(thread, input, origin, timelineStream);
  expect(await readDraft(summary, () => {})).toEqual({
    reply: "Voucher question",
  });

  expect(attach).toHaveBeenCalledWith("idle");
  expect(send).toHaveBeenCalledWith(
    JSON.stringify({ request: summaryRequest }),
    { idempotencyKey: "first" },
  );

  expect(create).toHaveBeenCalledOnce();
  create.mockResolvedValue({ session: { end }, delivery });
  const history = [{ request: summaryRequest, reply: "Voucher question" }];
  await ask(thread, { history, request: "What do I need to check?" });
  expect(JSON.parse(create.mock.calls[1][0].message).history).toEqual(history);

  // Changed context or identity must fall back to a fresh authorized turn.
  await ask(thread, { ...input, currentDraft: "New draft" });
  identity.mockResolvedValue(other);
  await ask(thread, input);
  expect(attach).toHaveBeenCalledOnce();
  expect(create).toHaveBeenCalledTimes(4);
});

test("approval continues only the original member's scoped session", async () => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("LETTERDESK_EVE_SECRET", randomUUID());
  const tenant = await createTenant();
  const team = randomUUID();
  const thread = randomUUID();
  await scoped(tenant, async (tx) => {
    await tx
      .insert(teams)
      .values({ tenantId: tenant, id: team, name: "Sales" });

    await tx.insert(messages).values({
      tenantId: tenant,
      thread,
      subject: "Demo",
      body: "Hello",
      sender: "a@example.org",
      recipient: "b@example.org",
      status: "received",
    });
  });

  const first = await addMember(tenant, team, randomUUID());
  const second = await addMember(tenant, team, randomUUID());
  identity.mockResolvedValue(first);
  expect((await ask(thread, { server: randomUUID() })).status).toBe(409);
  const catalog = await context(
    new Request(origin + "/api/agent-context", {
      method: "POST",
      headers: { authorization: "Bearer " + process.env.LETTERDESK_EVE_SECRET },
      body: JSON.stringify({
        scope: JSON.stringify({
          ...first,
          thread,
          server: "all",
          expires: Date.now() + 60_000,
        }),
        operation: { catalog: true },
      }),
    }),
  );

  expect(await catalog.json()).toEqual([]);
  create.mockResolvedValue({
    session: { end },
    delivery: {
      stream: () => [],
      result: async () => ({
        status: "awaiting-input",
        sessionId: "session",
        interactions: [
          {
            interactionId: "action",
            request: { kind: "approval", prompt: "Allow lookup?" },
          },
        ],
      }),
    },
  });

  const { approval } = await readDraft(
    await ask(thread, { server: "all" }, origin, draftStream),
    () => {},
  );

  expect(scopes.mock.lastCall?.[0]).not.toHaveProperty("server");
  if (!approval) {
    throw Error("Expected approval");
  }

  expect(approval.prompts).toEqual(["Allow lookup?"]);
  expect(end).not.toHaveBeenCalled();
  const decision = { ticket: approval.ticket, allow: true };
  identity.mockResolvedValue(second);
  expect((await ask(thread, { server: "all", decision })).ok).toBe(false);
  expect(attach).not.toHaveBeenCalled();
  identity.mockResolvedValue(first);
  const respond = vi.fn<() => Promise<unknown>>(async () => ({
    stream: () => [],
    result: async () => ({ status: "completed", reply: "Approved" }),
  }));

  attach.mockReturnValue({ respond, end });
  expect(await (await ask(thread, { server: "all", decision })).json()).toEqual(
    { reply: "Approved" },
  );

  expect(respond).toHaveBeenCalledWith([
    { interactionId: "action", optionId: "approve" },
  ]);

  expect(attach).toHaveBeenCalledWith("session");
  const next = await (await ask(thread, { server: "all" })).json();
  expect(
    await (
      await ask(thread, {
        server: "all",
        decision: { ticket: next.approval.ticket, allow: false },
      })
    ).json(),
  ).toEqual({ reply: "Tool request cancelled." });

  expect(respond).toHaveBeenCalledOnce();
});
