"use client";

import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";
import type { RouterClient } from "@orpc/server";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import {
  HydrationBoundary,
  QueryClientProvider,
  QueryClient,
  useQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";
import type { DehydratedState } from "@tanstack/react-query";
import { useState, useCallback, useEffect, useMemo } from "react";

import {
  loadInstagramHandles,
  pollInstagram,
} from "@/app/actions/channel-actions";
import type { privateRouter } from "@/lib/api/inbox";
import { displayAddress } from "@/lib/inbox/mail";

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

  const senderCount = useMemo(
    () =>
      new Set(
        data.messages
          .filter((m) => m.recipient === data.instagram)
          .map((m) => m.sender),
      ).size,
    [data.instagram, data.messages],
  );

  const { data: names } = useQuery({
    queryKey: ["instagram-handles", data.instagram, senderCount],
    queryFn: () => loadInstagramHandles(),
    enabled: !!data.instagram,
    staleTime: 15 * 60_000,
  });

  const messages = useMemo(
    () =>
      data.messages.map((message) => {
        if (!message.sender.startsWith("instagram:")) {
          return message;
        }

        return {
          ...message,
          senderLabel: displayAddress(message.sender, names),
          recipientLabel: displayAddress(message.recipient, names),
        };
      }),
    [data.messages, names],
  );

  useEffect(() => {
    if (!data.recoverInstagram) {
      return;
    }

    function check() {
      if (!document.hidden) {
        void pollInstagram()
          .then(refresh)
          .catch(() => {
            // A temporary connection failure is retried at the next interval.
          });
      }
    }

    check();
    const timer = setInterval(check, 120_000);
    document.addEventListener("visibilitychange", check);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [data.recoverInstagram, refresh]);

  return (
    <Desk
      {...data}
      messages={messages}
      names={names}
      account={account}
      onRevision={refresh}
    />
  );
}
