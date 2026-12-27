"use client";

import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import {
  HydrationBoundary,
  QueryClientProvider,
  QueryClient,
  useQueryClient,
  useSuspenseInfiniteQuery,
} from "@tanstack/react-query";
import type { DehydratedState } from "@tanstack/react-query";
import {
  useState,
  useCallback,
  useEffect,
  useMemo,
  useTransition,
} from "react";

import { setSettled } from "@/actions/inbox";
import { SettingsProvider } from "@/components/settings/provider";
import type { SettingsClient } from "@/lib/api/settings";
import { inboxOptions, initialSearch } from "@/lib/inbox/queries";
import type { InboxClient, Search } from "@/lib/inbox/queries";
import { confirmSettlement } from "@/lib/inbox/threads";
import type { SettlementChange } from "@/lib/inbox/threads";
import { sessionFetch } from "@/lib/workspace/session-fetch";

import { Desk } from "./desk";

type Account = { name: string; email: string; owner: boolean };

export function Inbox({
  state,
  account,
  returnCookie,
}: {
  returnCookie: string;
  state: DehydratedState;
  account: Account;
}) {
  const [cache] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={cache}>
      <HydrationBoundary state={state}>
        <LiveInbox account={account} returnCookie={returnCookie} />
      </HydrationBoundary>
    </QueryClientProvider>
  );
}

function LiveInbox({
  account,
  returnCookie,
}: {
  account: Account;
  returnCookie: string;
}) {
  const [client] = useState<InboxClient & { settings: SettingsClient }>(() =>
    createORPCClient(
      new RPCLink({
        origin: () => location.origin,
        url: "/api/rpc",
        fetch: sessionFetch,
      }),
    ),
  );

  const [search, setSearch] = useState(initialSearch);
  const [searching, transition] = useTransition();
  const cache = useQueryClient();
  const options = inboxOptions(client, search);
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetching,
    isRefetchError,
    isFetchNextPageError,
  } = useSuspenseInfiniteQuery(options);

  const first = data.pages[0];
  const [initialErasure] = useState(first.erasureVersion);
  const erased = data.pages.some(
    (page) => page.erasureVersion !== initialErasure,
  );

  useEffect(() => {
    if (erased) {
      // Discard inactive searches, conversation pages and local editor state.
      // A hard reload also replaces the old server hydration snapshot.
      cache.clear();
      location.reload();
    }
  }, [cache, erased]);

  const visible = useMemo(() => {
    const { pages } = data;
    // A new arrival can shift offset boundaries during "load more".
    const messages = new Map(
      pages.flatMap((page) =>
        page.messages.map((message) => [message.id, message] as const),
      ),
    );

    return {
      messages: Array.from(messages.values()),
      progress: pages.flatMap((page) => page.progress),
      suggestions: pages.flatMap((page) => page.suggestions),
      settledIds: pages.flatMap((page) => page.settledIds),
      names: Object.fromEntries(
        pages.flatMap((page) => Object.entries(page.names)),
      ),
      decisions: {
        ...first.decisions,
        records: Object.fromEntries(
          pages.flatMap((page) => Object.entries(page.decisions.records)),
        ),
      },
    };
  }, [data, first]);

  const filter = useCallback((next: Search) => {
    transition(() => setSearch(next));
  }, []);

  const refresh = useMemo(() => {
    let refreshing = false;
    let queued = false;

    async function reconcile() {
      refreshing = true;
      try {
        do {
          queued = false;
          await cache.invalidateQueries({ queryKey: ["inbox"] });
        } while (queued);
      } finally {
        refreshing = false;
      }
    }

    return () => {
      // Finish the current read even under sustained traffic. A later commit
      // needs one more snapshot because it may have missed that read.
      if (refreshing) {
        queued = true;
      } else {
        void reconcile();
      }
    };
  }, [cache]);

  async function settle(change: SettlementChange) {
    if (!(await setSettled(change))) {
      return false;
    }

    const { queryKey } = options;
    await cache.cancelQueries({ queryKey });
    cache.setQueryData(
      queryKey,
      (snapshot) =>
        snapshot && {
          ...snapshot,
          pages: snapshot.pages.map((page) => confirmSettlement(page, change)),
        },
    );

    refresh();

    return true;
  }

  if (erased) {
    return null;
  }

  return (
    <SettingsProvider
      owner={account.owner}
      client={client.settings}
      returnCookie={returnCookie}
    >
      <Desk
        {...first}
        {...visible}
        refreshFailed={isRefetchError}
        client={client}
        onSearch={filter}
        searching={searching}
        more={
          hasNextPage && (
            <button
              type="button"
              className="w-full rounded-lg py-3 text-ui text-muted-foreground hover:bg-selected"
              disabled={isFetching}
              onClick={() => void fetchNextPage()}
            >
              {isFetchNextPageError
                ? "Retry loading conversations"
                : "Load more conversations"}
            </button>
          )
        }
        account={account}
        onRevision={refresh}
        settle={settle}
      />
    </SettingsProvider>
  );
}
