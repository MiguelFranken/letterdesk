import { expect, test } from "vitest";
import { taskInstructions } from "../../agent/instructions/task";

test("sidebar protocol only includes editing guidance for a working draft", () => {
  const plain = taskInstructions({});
  expect(plain).toContain("render_ui");
  expect(plain).not.toMatch(/currentDraft|eve__|approval UI/);
  const edit = taskInstructions({ hasDraft: true, server: "all" });
  expect(edit).toContain("currentDraft");
  expect(edit).toContain("eve__search");
  expect(edit).toContain("approval UI");
});
test("automatic drafting never sees sidebar controls, even with a connector", () => {
  for (const server of [undefined, "all"]) {
    const prompt = taskInstructions({ run: "run", server, hasDraft: true });
    expect(prompt).not.toMatch(/render_ui|currentDraft|approval UI|operator/);
    expect(prompt).toContain("customer-facing");
    expect(prompt.includes("eve__tool")).toBe(!!server);
  }
});
