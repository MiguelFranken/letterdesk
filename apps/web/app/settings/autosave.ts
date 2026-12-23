export type Snapshot<T> = {
  value: T;
  version: string | null;
};

export type SettingsWrite<T> = (
  value: T,
  saved: Snapshot<T>,
) => Promise<Snapshot<T>>;

export const typingDelay = 750;

export function createAutosave<T>(
  initial: Snapshot<T>,
  write: SettingsWrite<T>,
  report: () => void,
  settled: () => void,
) {
  let state = { value: initial.value, saved: initial, reset: 0 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing = false;
  let queued = false;
  const listeners = new Set<() => void>();

  function publish(next: typeof state) {
    state = next;
    for (const listener of listeners) {
      listener();
    }
  }

  async function persist(value: T) {
    try {
      return await write(value, state.saved);
    } catch {
      await new Promise((resolve) => {
        setTimeout(resolve, 600);
      });

      return write(value, state.saved);
    }
  }

  // Only one request may consume a revision. While it runs, retain the
  // latest full draft and let its own debounce expire independently.
  async function drain() {
    if (writing || timer || !queued) {
      return;
    }

    writing = true;
    queued = false;
    const value = state.value;
    try {
      const saved = await persist(value);
      publish({ ...state, saved, value: queued ? state.value : saved.value });
    } catch {
      if (!queued) {
        publish({ ...state, value: state.saved.value, reset: state.reset + 1 });
        report();
      }
    } finally {
      writing = false;
      if (!queued) {
        settled();
      }

      void drain();
    }
  }

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    void drain();
  }

  function update(value: T, delay = 0) {
    queued = true;
    publish({ ...state, value });
    clearTimeout(timer);
    if (delay) {
      timer = setTimeout(flush, delay);
    } else {
      flush();
    }
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);

    return () => {
      listeners.delete(listener);
    };
  }

  function sync(incoming: Snapshot<T>) {
    if (!queued && !writing && incoming.version !== state.saved.version) {
      publish({
        value: incoming.value,
        saved: incoming,
        reset: state.reset + 1,
      });
    }
  }

  return { update, subscribe, flush, sync, snapshot: () => state };
}
