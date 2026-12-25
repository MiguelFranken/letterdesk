import type { RouterClient } from "@orpc/server";
import { infiniteQueryOptions } from "@tanstack/react-query";

import type { privateRouter } from "../api/inbox";
import type { ListInput } from "./pages";

export type InboxClient = RouterClient<typeof privateRouter>;
export type Search = Omit<ListInput, "page">;
export const initialSearch: Search = { query: "", filters: {} };

export function inboxOptions(client: InboxClient, search = initialSearch) {
  return infiniteQueryOptions({
    queryKey: ["inbox", search] as const,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      client.inbox({ ...search, page: pageParam }, { signal }),
    getNextPageParam: (last) => last.nextPage,
    staleTime: Infinity,
  });
}
