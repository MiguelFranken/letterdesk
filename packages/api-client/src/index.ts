import { createORPCClient } from "@orpc/client";
import { RPCLink } from "@orpc/client/fetch";

import type { LetterdeskClient } from "@letterdesk/api-contract";

export type { LetterdeskClient };

export function createLetterdeskClient(options: {
  origin: string;
  fetch?: typeof fetch;
  headers?: () => Promise<Record<string, string>>;
}): LetterdeskClient {
  return createORPCClient(
    new RPCLink({
      origin: options.origin,
      url: "/api/rpc",
      fetch: options.fetch,
      headers: options.headers,
    }),
  );
}
