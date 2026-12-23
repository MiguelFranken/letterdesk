"use client";

import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import {
  HydrationBoundary,
  QueryClientProvider,
  QueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import type { DehydratedState } from "@tanstack/react-query";
import { useState, useCallback } from "react";

import type { privateRouter } from "@/lib/api/inbox";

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
  const [api] = useState(() => {
    const client: RouterClient<typeof privateRouter> = createORPCClient(
      new RPCLink({ origin: () => location.origin, url: "/api/rpc" }),
    );

    return createTanstackQueryUtils(client);
  });

  const { data, refetch } = useSuspenseQuery(
    api.inbox.queryOptions({ input: undefined, staleTime: Infinity }),
  );

  const refresh = useCallback(() => {
    // A second revision check must not cancel a slow inbox download.
    void refetch({ cancelRefetch: false });
  }, [refetch]);

  return <Desk {...data} account={account} onRevision={refresh} />;
}
