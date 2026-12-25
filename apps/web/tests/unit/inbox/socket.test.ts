import { afterEach, expect, test, vi } from "vitest";

import { useInboxSocket } from "@/components/inbox/use-socket";

const effects = vi.hoisted(() => ({
  cleanup: undefined as (() => void) | undefined,
}));

vi.mock("react", () => ({
  useEffect(effect: () => () => void) {
    effects.cleanup = effect();
  },
  useEffectEvent: (callback: unknown) => callback,
  useState: () => ["", vi.fn<() => void>()],
}));

afterEach(() => {
  effects.cleanup?.();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function TestInbox(available = true) {
  vi.useFakeTimers();
  const sockets: Array<Socket> = [];

  class Socket {
    onmessage?: (message: { data: string }) => void;
    onclose?: (event: { code: number }) => void;
    close = vi.fn<() => void>();

    constructor(readonly url: URL) {
      sockets.push(this);
    }
  }

  const page = Object.assign(new EventTarget(), { hidden: false });
  const window = Object.assign(new EventTarget(), { WebSocket: Socket });
  const replace = vi.fn<(url: string) => void>();
  const fetch = vi.fn<() => void>();
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", window);
  vi.stubGlobal("WebSocket", Socket);
  vi.stubGlobal("fetch", fetch);
  vi.stubGlobal("location", {
    href: "https://example.org/",
    protocol: "https:",
    replace,
  });

  const refresh = vi.fn<() => void>();
  useInboxSocket(true, available, "a".repeat(64), refresh);

  return { page, window, sockets, replace, refresh, fetch };
}

test("only changes or a mismatched revision trigger a socket refresh", () => {
  const { sockets, refresh, fetch, replace } = TestInbox();
  const [first] = sockets;
  expect(first.url.href).toBe("wss://example.org/api/ws");
  first.onmessage?.({ data: "a".repeat(64) });
  first.onmessage?.({ data: "alive" });
  expect(refresh).not.toHaveBeenCalled();
  first.onmessage?.({ data: "changed" });
  first.onclose?.({ code: 1013 });
  vi.advanceTimersByTime(1600);
  expect(sockets).toHaveLength(2);
  first.onmessage?.({ data: "changed" });
  expect(refresh).toHaveBeenCalledOnce();
  sockets[1].onmessage?.({ data: "b".repeat(64) });
  expect(refresh).toHaveBeenCalledTimes(2);
  sockets[1].onclose?.({ code: 4001 });
  expect(replace).toHaveBeenCalledWith("/login");
  expect(fetch).not.toHaveBeenCalled();
});

test("hidden tabs and disconnected clients never poll the inbox", () => {
  const { sockets, page, fetch, refresh } = TestInbox();
  vi.advanceTimersByTime(40_000);
  expect(sockets[0].close).toHaveBeenCalledOnce();
  expect(sockets).toHaveLength(2);
  page.hidden = true;
  page.dispatchEvent(new Event("visibilitychange"));
  vi.advanceTimersByTime(600_000);
  expect(sockets).toHaveLength(2);
  expect(refresh).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
  page.hidden = false;
  page.dispatchEvent(new Event("visibilitychange"));
  expect(sockets).toHaveLength(3);
});

test("without Redis, focus allows catch-up without a recurring request", () => {
  const { window, refresh, sockets, fetch } = TestInbox(false);
  vi.advanceTimersByTime(600_000);
  expect(sockets).toHaveLength(0);
  expect(refresh).not.toHaveBeenCalled();
  window.dispatchEvent(new Event("focus"));
  expect(refresh).toHaveBeenCalledOnce();
  expect(fetch).not.toHaveBeenCalled();
});

test("returning from idle checks the inbox once even without live updates", () => {
  const { window, refresh } = TestInbox(false);
  vi.advanceTimersByTime(300_000);
  window.dispatchEvent(new Event("pointerdown"));
  window.dispatchEvent(new Event("keydown"));
  expect(refresh).toHaveBeenCalledOnce();
});
