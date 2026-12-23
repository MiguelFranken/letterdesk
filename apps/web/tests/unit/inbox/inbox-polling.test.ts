import { afterEach, expect, test, vi } from "vitest";

import { useInboxPolling } from "@/components/inbox/use-polling";

const effects = vi.hoisted(() => ({
  cleanup: undefined as (() => void) | undefined,
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("react", () => ({
  useEffect(effect: () => () => void) {
    effects.cleanup = effect();
  },
  useState: () => [false, vi.fn<() => void>()],
  useRef: () => ({ current: 0 }),
}));

afterEach(() => {
  effects.cleanup?.();
  vi.useRealTimers();
});

test.each([
  { fast: false, delay: 5000 },
  { fast: true, delay: 2000 },
])("polls after $delay ms and pauses while hidden", async ({ fast, delay }) => {
  vi.useFakeTimers();
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", new EventTarget());
  const fetchRevision = vi.fn<() => Promise<Response>>(
    async () => new Response("b".repeat(64)),
  );

  vi.stubGlobal("fetch", fetchRevision);
  const refresh = vi.fn<() => void>();

  useInboxPolling("a".repeat(64), fast, refresh);
  await vi.advanceTimersByTimeAsync(delay - 1);
  expect(fetchRevision).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(refresh).toHaveBeenCalledOnce();

  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  await vi.advanceTimersByTimeAsync(60_000);
  expect(fetchRevision).toHaveBeenCalledOnce();
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  expect(fetchRevision).toHaveBeenCalledTimes(2);
});
