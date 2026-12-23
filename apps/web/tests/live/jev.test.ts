import { test, expect } from "vitest";

import { classify } from "@/lib/decisions/classify";
import { defaults } from "@letterdesk/database/policy";
import type { Policy } from "@letterdesk/database/policy";

const policy: Policy = {
  ...defaults,
  topic: "automatic",
  priority: "automatic",
  tags: [
    {
      id: "v",
      name: "Vouchers",
      criteria: "Gift cards and voucher purchases or redemption",
      archived: false,
      color: "#334455",
    },
    {
      id: "b",
      name: "Bookings",
      criteria: "Class reservations, cancellations and changes",
      archived: false,
      color: "#334455",
    },
  ],
};

const mail = (body: string, status = "received") => ({
  body,
  status,
  subject: "Support",
  created_at: new Date("2026-06-02T10:00:00Z"),
});

const question = mail("Can I buy a gift voucher for a friend?");
const answer = mail("Yes, gift vouchers are available in our shop.", "sent");

async function evaluate(...items: Array<ReturnType<typeof mail>>) {
  const result = await classify(policy, {}, items, items.length > 1);
  const { answers, probabilities, tokens } = result;
  console.info({ answers, probabilities, tokens });
  expect(result.failed).toBe(false);
  expect(result.calls).toBe(1);
  expect(tokens).toBeGreaterThan(0);

  return result;
}

test("classifies new voucher enquiries without settlement", async () => {
  const result = await evaluate(question);
  expect(result.data.topic?.value).toBe("v");
  expect(result.answers.settle).toBeUndefined();
});

test("recognizes resolution across languages", async () => {
  const result = await evaluate(
    question,
    answer,
    mail("Danke, hat alles geklappt!"),
  );

  expect(result.close).toBe(true);
});

test("thanks with a follow-up stays open", async () => {
  const result = await evaluate(
    question,
    answer,
    mail("Thanks, but how long is a voucher valid?"),
  );

  expect(result.close).toBe(false);
});

test("a promised investigation still needs action", async () => {
  const result = await evaluate(
    mail("My voucher is not working."),
    mail("We will investigate and email you our findings tomorrow.", "sent"),
    mail("Thank you, I look forward to the update."),
  );

  expect(result.close).toBe(false);
});

test("time-sensitive booking disruption receives elevated priority", async () => {
  const result = await evaluate(
    mail(
      "My class begins in 10 minutes. My confirmed reservation disappeared and the receptionist refuses entry. Please restore the booking immediately or I will miss the entire class.",
    ),
  );

  expect(result.data.topic?.value).toBe("b");
  expect(["urgent", "high"]).toContain(result.data.priority?.value);
});

test("unrelated FYI stays uncategorized", async () => {
  const result = await evaluate(
    mail("Just FYI, I received the newsletter. No action needed."),
  );

  expect(result.data.topic?.value).toBeUndefined();
  expect(result.data.priority?.value).toBe("low");
});
