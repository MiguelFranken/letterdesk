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
import { useState, useCallback, useMemo, useTransition } from "react";

import { setSettled } from "@/app/actions/inbox-actions";
import { inboxOptions, initialSearch } from "@/lib/inbox/queries";
import type { InboxClient, Search } from "@/lib/inbox/queries";
import { confirmSettlement } from "@/lib/inbox/threads";
import type { SettlementChange } from "@/lib/inbox/threads";

import { Desk } from "./desk";

type Account = { name: string; email: string };

export function Inbox({
  state,
  account,
}: {
  state: DehydratedState;
  account: Account;
}) {
  const [cache] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={cache}>
      <HydrationBoundary state={state}>
        <LiveInbox account={account} />
      </HydrationBoundary>
    </QueryClientProvider>
  );
}

function LiveInbox({ account }: { account: Account }) {
  const [client] = useState<InboxClient>(() =>
    createORPCClient(
      new RPCLink({ origin: () => location.origin, url: "/api/rpc" }),
    ),
  );

  const [search, setSearch] = useState(initialSearch);
  const [searching, transition] = useTransition();
  const cache = useQueryClient();
  const options = inboxOptions(client, search);
  const { data, fetchNextPage, hasNextPage, isFetching, isFetchNextPageError } =
    useSuspenseInfiniteQuery(options);

  const first = data.pages[0];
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

  const refresh = useCallback(() => {
    // Inactive searches must also be stale when the operator returns.
    void cache.invalidateQueries({ queryKey: ["inbox"] });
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

  return (
    <Desk
      {...first}
      {...visible}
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
  );
}
