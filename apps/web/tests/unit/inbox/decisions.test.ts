import { expect, test, vi } from "vitest";

import { classify } from "@/lib/decisions/classify";
import { display, matchesFilters } from "@/lib/decisions/types";
import { defaults, policySchema } from "@letterdesk/database/policy";
import type { Policy } from "@letterdesk/database/policy";

const decide = vi.hoisted(() =>
  vi.fn<(request: { questions: unknown }) => Promise<unknown>>(),
);

vi.mock("eve/ai", () => ({ decide }));

const tag = {
  id: crypto.randomUUID(),
  name: "Vouchers",
  criteria: "Gift cards",
  archived: false,
  color: "#aabbcc",
};

const policy: Policy = {
  ...defaults,
  tags: [tag],
  topic: "automatic",
  priority: "automatic",
};

const mail = {
  body: "Can I buy a gift card?",
  subject: "Gift card",
  status: "received",
  created_at: new Date(),
};

function answer(values: Record<string, string | number>) {
  const answers = Object.fromEntries(
    Object.entries(values).map(([field, value]) => [
      field,
      typeof value === "number"
        ? { type: "boolean", probability: value }
        : { type: "choice", choice: value },
    ]),
  );

  decide.mockResolvedValueOnce({ answers, usage: { totalTokens: 10 } });
}

test("policy validation rejects duplicate names and invalid time zones", () => {
  expect(policySchema.safeParse(policy).success).toBe(true);
  for (const patch of [
    { tags: [tag, { ...tag, name: " VOUCHERS ", id: crypto.randomUUID() }] },
    { zone: "Mars/Olympus" },
  ]) {
    expect(policySchema.safeParse({ ...policy, ...patch }).success).toBe(false);
  }
});

test("first mail batches topic and priority", async () => {
  answer({ matches: 0.95, priority: "normal" });
  const result = await classify(policy, {}, [mail], false);
  expect(result.calls).toBe(1);
  expect(result.data.topic?.value).toBe(tag.id);
  expect(result.data.priority?.value).toBe("normal");
  expect(decide.mock.calls[0][0].questions).not.toHaveProperty("resolved");
});

test("lowering urgent priority requires review", async () => {
  answer({ matches: 0.95, priority: "low" });
  const result = await classify(
    { ...policy, topic: "suggest" },
    {
      priority: { value: "urgent", by: "ai" },
    },
    [mail],
    false,
  );

  expect(result.tokens).toBe(10);
  expect(result.data.topic?.suggestion?.value).toBe(tag.id);
  expect(result.data.priority?.value).toBe("urgent");
  expect(result.data.priority?.suggestion?.value).toBe("low");
});

test("settlement suggestion preserves the topic and a current urgent answer vetoes closing", async () => {
  answer({
    resolved: 0.97,
    outstanding: 0.03,
    matches: 0.1,
    priority: "unknown",
  });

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

  answer({
    resolved: 0.97,
    outstanding: 0.03,
    matches: 0.1,
    priority: "urgent",
  });

  const conflict = await classify(policy, previous, [mail, mail], true);
  expect(conflict.close).toBe(false);
  expect(conflict.data.priority?.value).toBe("urgent");
});

test("never close on missing context, failed delivery or manual response", async () => {
  for (const history of [
    [{ ...mail, body: "x".repeat(20_000) }, mail],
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
  answer({ matches: 0.9, priority: "foreign" });
  const invalid = await classify(policy, {}, [mail], false);
  expect(invalid.failed).toBe(true);
  expect(invalid.data).toEqual({});

  const manual = { value: null, by: "manual" as const };
  const prior = { topic: manual, priority: manual };
  const locked = await classify(policy, prior, [mail], false);
  expect(locked.data).toEqual(prior);
  expect(locked.calls).toBe(0);
});

test("inbox labels and filters distinguish unset and medium priority", () => {
  const catalog = {
    tags: [tag],
    records: {
      one: {
        version: "1",
        data: { priority: { value: "normal" }, topic: { value: tag.id } },
      },
    },
  };

  expect(display(catalog, "topic", tag.id)).toBe("Vouchers");
  expect(display(catalog, "priority", "urgent")).toBe("Urgent");
  expect(display(catalog, "priority", "normal")).toBe("Medium");
  expect(display(catalog, "priority")).toBe("No priority");
  expect(display(catalog, "settle")).toBe("Settle now");
  const { data } = catalog.records.one;
  expect(matchesFilters({ priority: "normal" }, "inbox", false, data)).toBe(
    true,
  );

  expect(matchesFilters({ priority: "none" }, "inbox", false)).toBe(true);
  expect(matchesFilters({ priority: "normal" }, "inbox", false)).toBe(false);

  const filters = {
    topic: tag.id,
    channel: "sales",
    status: "settled",
    priority: "normal",
  };

  expect(matchesFilters(filters, "sales", true, data)).toBe(true);
  expect(matchesFilters(filters, "sales", false, data)).toBe(false);
  expect(matchesFilters(filters, "support", true, data)).toBe(false);
  expect(matchesFilters(filters, "sales", true, {})).toBe(false);
});

test("a forced topic choice needs independent evidence of a match", async () => {
  const other = { ...tag, id: crypto.randomUUID(), name: "Bookings" };
  for (const matches of [0.2, 0.69, 0.96]) {
    answer({ matches, topic: "tag1", priority: "normal" });
    const result = await classify(
      { ...policy, tags: [tag, other] },
      {},
      [mail],
      false,
    );

    expect(result.calls).toBe(1);
    expect(result.data.priority?.value).toBe("normal");
    expect(result.data.topic?.value).toBe(
      matches === 0.96 ? other.id : undefined,
    );
  }
});

test("uncertain resolution or an open request vetoes settlement", async () => {
  for (const [resolved, outstanding] of [
    [0.89, 0.01],
    [0.99, 0.8],
    [0.98, 0.11],
  ]) {
    answer({ resolved, outstanding });
    const result = await classify(defaults, {}, [mail, mail], true);
    expect(result.failed).toBe(false);
    expect(result.close).toBe(false);
    expect(result.calls).toBe(1);
  }
});

test("missing and malformed probabilities fail the entire batch", async () => {
  for (const outstanding of [Number.NaN, 1.1, -1, "no", undefined]) {
    const values: Record<string, number | string> = {
      resolved: 1,
      priority: "high",
    };

    if (outstanding !== undefined) {
      values.outstanding = outstanding;
    }

    answer(values);
    const result = await classify(
      { ...defaults, priority: "automatic" },
      {},
      [mail, mail],
      true,
    );

    expect(result.failed).toBe(true);
    expect(result.close).toBe(false);
    expect(result.data).toEqual({});
  }
});
