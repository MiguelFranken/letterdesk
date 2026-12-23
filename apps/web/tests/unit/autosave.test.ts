import { afterEach, expect, test, vi } from "vitest";

import { createAutosave, typingDelay } from "@/app/settings/autosave";
import type { SettingsWrite } from "@/app/settings/autosave";

function setup() {
  vi.useFakeTimers();
  const report = vi.fn<() => void>();
  const settled = vi.fn<() => void>();
  const write = vi.fn<SettingsWrite<string>>(async (value) => ({
    value,
    version: value,
  }));

  const queue = createAutosave(
    { value: "old", version: null },
    write,
    report,
    settled,
  );

  return { queue, write, report, settled };
}

afterEach(() => {
  vi.useRealTimers();
});

test("shows text immediately and writes only the final edit after a pause", async () => {
  const { queue, write } = setup();
  queue.update("a", typingDelay);
  await vi.advanceTimersByTimeAsync(500);
  queue.update("ab", typingDelay);
  expect(queue.snapshot().value).toBe("ab");
  await vi.advanceTimersByTimeAsync(typingDelay - 1);
  expect(write).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(write).toHaveBeenCalledTimes(1);
  expect(queue.snapshot().saved.value).toBe("ab");
});

test("serializes writes with the latest version and preserves newer input", async () => {
  const { queue, write, settled } = setup();
  queue.update("first");
  queue.update("second");
  queue.update("third", typingDelay);
  queue.sync({ version: "stale", value: "stale" });
  await vi.advanceTimersByTimeAsync(100);
  expect(queue.snapshot().value).toBe("third");
  expect(write).toHaveBeenCalledTimes(1);
  queue.flush();
  await vi.runAllTimersAsync();
  expect(write).toHaveBeenLastCalledWith("third", {
    value: "first",
    version: "first",
  });

  expect(write).toHaveBeenCalledTimes(2);
  expect(settled).toHaveBeenCalledTimes(1);
});

test("retries silently then rolls back to the last confirmed edit on persistent failure", async () => {
  const { queue, write, report } = setup();
  write.mockRejectedValueOnce(Error());
  queue.update("confirmed");
  await vi.runAllTimersAsync();
  expect(write).toHaveBeenCalledTimes(2);
  expect(report).not.toHaveBeenCalled();
  write.mockRejectedValue(Error());
  queue.update("failed");
  await vi.runAllTimersAsync();
  expect(write).toHaveBeenCalledTimes(4);
  expect(report).toHaveBeenCalledTimes(1);
  expect(queue.snapshot()).toMatchObject({ reset: 1, value: "confirmed" });
});

test("a failed older write cannot roll back a later successful edit", async () => {
  const { queue, write, report } = setup();
  write.mockRejectedValueOnce(Error()).mockRejectedValueOnce(Error());
  queue.update("first");
  queue.update("latest");
  await vi.runAllTimersAsync();
  expect(queue.snapshot().saved.value).toBe("latest");
  expect(report).not.toHaveBeenCalled();
});
