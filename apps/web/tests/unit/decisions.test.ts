import { expect, test, vi } from "vitest";
import { classify } from "@/lib/decisions/classify";
import { defaults, policySchema, type Policy } from "@/lib/decisions/policy";
import { display, matchesFilter } from "@/lib/decisions/types";

const decide = vi.hoisted(() =>
  vi.fn<(request: { questions: unknown }) => Promise<unknown>>(),
);
vi.mock("eve/ai", () => ({ decide }));

const sales = crypto.randomUUID();
const tag = {
  id: crypto.randomUUID(),
  name: "Vouchers",
  criteria: "Gift cards",
  archived: false,
  color: "#aabbcc",
  team: sales,
};
const policy: Policy = {
  ...defaults,
  tags: [tag],
  topic: "automatic",
  team: "automatic",
  priority: "automatic",
  routes: [{ id: sales, remit: "Gift card sales" }],
};

const mail = {
  body: "Can I buy a gift card?",
  subject: "Gift card",
  status: "received",
  created_at: new Date(),
};

function answer(values: Record<string, string>) {
  const answers = Object.fromEntries(
    Object.entries(values).map(([field, choice]) => [field, { choice }]),
  );
  decide.mockResolvedValueOnce({ answers, usage: { totalTokens: 10 } });
}

test("policy validation rejects overlapping catalogs and invalid routes", () => {
  expect(policySchema.safeParse(policy).success).toBe(true);
  for (const patch of [
    { tags: [tag, { ...tag, name: " VOUCHERS ", id: crypto.randomUUID() }] },
    { routes: [{ id: sales, remit: "" }] },
    { routes: [...policy.routes, ...policy.routes] },
    { zone: "Mars/Olympus" },
  ]) {
    expect(policySchema.safeParse({ ...policy, ...patch }).success).toBe(false);
  }
});

test("a single team needs no tag or model call and respects review mode", async () => {
  const config: Policy = {
    ...defaults,
    team: "suggest",
    routes: policy.routes,
  };
  const result = await classify(config, {}, [mail], false);
  expect(result.calls).toBe(0);
  expect(result.data.team).toEqual({
    suggestion: { value: sales, by: "rule" },
  });
});

test("old tag mappings cannot override an unclear team choice", async () => {
  const routes = [
    ...policy.routes,
    { id: crypto.randomUUID(), remit: "Bookings" },
  ];
  answer({ topic: "tag0", priority: "normal" });
  answer({ team: "none" });
  const result = await classify({ ...policy, routes }, {}, [mail], false);
  expect(result.data.team).toBeUndefined();
  expect(policySchema.parse(policy).tags[0]).not.toHaveProperty("team");
});

test("first mail batches topic and priority and resolves routing locally", async () => {
  answer({ topic: "tag0", priority: "normal" });
  const result = await classify(policy, {}, [mail], false);
  expect(result.calls).toBe(1);
  expect(result.data.team).toEqual({ value: sales, by: "rule" });
  expect(result.data.topic?.value).toBe(tag.id);
  expect(result.data.priority?.value).toBe("normal");
  expect(decide.mock.calls[0][0].questions).not.toHaveProperty("settle");
});

test("suggestions never drive routing and transfers require review", async () => {
  answer({ topic: "tag0", priority: "low" });
  answer({ team: "team0" });
  const result = await classify(
    {
      ...policy,
      topic: "suggest",
      routes: [
        ...policy.routes,
        { id: crypto.randomUUID(), remit: "Bookings" },
      ],
    },
    {
      team: { value: "previous", by: "ai" },
      priority: { value: "urgent", by: "ai" },
    },
    [mail],
    false,
  );
  expect(result.tokens).toBe(20);
  expect(result.data.topic?.suggestion?.value).toBe(tag.id);
  expect(result.data.priority?.value).toBe("urgent");
  expect(result.data.priority?.suggestion?.value).toBe("low");
  expect(result.data.team?.value).toBe("previous");
  expect(result.data.team?.suggestion).toEqual({ value: sales, by: "ai" });
});

test("settlement suggestion preserves ownership and a current urgent answer vetoes closing", async () => {
  answer({ settle: "yes", topic: "keep", priority: "unknown" });
  const previous = { topic: { value: tag.id, by: "ai" as const } };
  const suggestion = await classify(
    { ...policy, settle: "suggest" },
    previous,
    [mail, mail],
    true,
  );
  expect(suggestion.close).toBe(false);
  expect(suggestion.data.settle?.suggestion?.value).toBe("yes");
  expect(suggestion.data.topic).toEqual(previous.topic);
  expect(suggestion.data.team).toBeUndefined();

  answer({ settle: "yes", topic: "keep", priority: "urgent" });
  const conflict = await classify(policy, previous, [mail, mail], true);
  expect(conflict.close).toBe(false);
  expect(conflict.data.priority?.value).toBe("urgent");
});

test("never close on missing context, failed delivery or manual response", async () => {
  for (const history of [
    [{ ...mail, body: "x".repeat(20000) }, mail],
    [{ ...mail, status: "failed" }, mail],
    [{ ...mail, status: "pending" }, mail],
    [mail, { ...mail, status: "sent" }],
  ]) {
    const result = await classify(defaults, {}, history, true);
    expect(result.close).toBe(false);
  }
  expect(decide).not.toHaveBeenCalled();
});

test("invalid answers discard changes and manual locks skip inference", async () => {
  answer({ topic: "foreign", priority: "high" });
  const invalid = await classify(policy, {}, [mail], false);
  expect(invalid.failed).toBe(true);
  expect(invalid.data).toEqual({});

  const manual = { value: null, by: "manual" as const };
  const prior = { topic: manual, team: manual, priority: manual };
  const locked = await classify(policy, prior, [mail], false);
  expect(locked.data).toEqual(prior);
  expect(locked.calls).toBe(0);
});

test("inbox labels and filters distinguish manual clears, urgency and assignment", () => {
  const catalog = {
    tags: [tag],
    teams: [{ id: sales, name: "Sales" }],
    mine: sales,
    records: {
      one: {
        version: "1",
        data: { team: { value: sales }, topic: { value: tag.id } },
      },
    },
  };
  expect(display(catalog, "topic", tag.id)).toBe("Vouchers");
  expect(display(catalog, "priority", "urgent")).toBe("Urgent");
  expect(display(catalog, "team", sales)).toBe("Sales");
  expect(display(catalog, "settle")).toBe("Settle now");
  expect(matchesFilter(catalog, "one", "mine")).toBe(true);
  expect(matchesFilter(catalog, "one", "priority:normal")).toBe(true);
  expect(matchesFilter(catalog, "one", "topic:" + tag.id)).toBe(true);
  expect(matchesFilter(catalog, "two", "team:")).toBe(true);
  expect(matchesFilter(catalog, "two", "mine")).toBe(false);
});
