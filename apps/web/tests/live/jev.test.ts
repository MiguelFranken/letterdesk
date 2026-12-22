import { test, expect } from "vitest";
import { classify } from "@/lib/decisions/classify";
import { defaults, type Policy } from "@/lib/decisions/policy";

const policy: Policy = {
  ...defaults,
  topic: "automatic",
  priority: "automatic",
  team: "automatic",
  tags: [
    {
      id: "v",
      name: "Vouchers",
      criteria: "Gift cards and voucher purchases or redemption",
      archived: false,
      color: "#334455",
      team: "sales",
    },
    {
      id: "b",
      name: "Bookings",
      criteria: "Class reservations, cancellations and changes",
      archived: false,
      color: "#334455",
      team: null,
    },
  ],
  routes: [
    { id: "sales", remit: "Gift cards, products and sales" },
    {
      id: "support",
      remit: "Booking and reservation problems, changing a class.",
    },
  ],
};
const mail = (body: string, status = "received") => ({
  body,
  status,
  subject: "Support",
  created_at: new Date("2026-06-02T10:00:00Z"),
});
test("Jev classifies synthetic conversations through the real Gateway", async () => {
  const question = mail("Can I buy a gift voucher for a friend?");
  const answer = mail("Yes, gift vouchers are available in our shop.", "sent");
  const samples = [
    [question],
    [question, answer, mail("Danke, hat alles geklappt!")],
    [question, answer, mail("Thanks, but how long is a voucher valid?")],
    [
      mail(
        "My class begins in 10 minutes. My confirmed reservation disappeared and the receptionist refuses entry. Please restore the booking immediately or I will miss the entire class.",
      ),
    ],
    [mail("Just FYI, I received the newsletter. No action needed.")],
  ];
  const results = [];
  for (const items of samples) {
    const r = await classify(policy, {}, items, items.length > 1);
    console.log({
      answers: r.answers,
      calls: r.calls,
      tokens: r.tokens,
      failed: r.failed,
    });
    expect(r.failed).toBe(false);
    expect(r.tokens).toBeGreaterThan(0);
    results.push(r);
  }
  expect(results[0].data.topic?.value).toBe("v");
  expect(results[0].data.team?.by).toBe("rule");
  expect(results[0].answers.settle).toBeUndefined();
  expect(results[1].close).toBe(true);
  expect(results[2].close).toBe(false);
  expect(results[3].data.topic?.value).toBe("b");
  expect(results[3].data.team?.value).toBe("support");
  expect(["urgent", "high"]).toContain(results[3].data.priority?.value);
  expect(results[4].data.topic?.value).toBeUndefined();
  expect(results[4].data.priority?.value).toBe("low");
}, 120000);
