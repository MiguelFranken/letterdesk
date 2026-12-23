import { lookup } from "node:dns";

import ipaddr from "ipaddr.js";
import { Agent, fetch as secureFetch } from "undici";
import type { RequestInit as RemoteInit } from "undici";

export function publicUrl(value: string | URL) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    !url.hostname.includes(".") ||
    ipaddr.isValid(url.hostname.replaceAll(/^\[|\]$/g, ""))
  ) {
    throw Error("Use a public HTTPS hostname");
  }

  return url;
}

// Validate the address actually used by the socket, including OAuth discovery.
export function isPublic(address: string) {
  return ipaddr.parse(address).range() === "unicast";
}

const dispatcher = new Agent({
  connect: {
    lookup(host, options, callback) {
      lookup(host, { ...options, all: true }, (error, addresses) => {
        if (
          error ||
          !addresses.length ||
          addresses.some((a) => !isPublic(a.address))
        ) {
          return callback(error ?? Error("Non-public address"), "", 4);
        }

        if (options.all) {
          callback(null, addresses);
        } else {
          callback(null, addresses[0].address, addresses[0].family);
        }
      });
    },
  },
  maxResponseSize: 1_048_576,
});

export async function remoteFetch(input: string | URL, init?: RequestInit) {
  const url = publicUrl(input);
  const timeout = AbortSignal.timeout(12_000);
  const options = {
    ...init,
    dispatcher,
    redirect: "error" as const,
    cache: "no-store" as const,
    signal: init?.signal ? AbortSignal.any([timeout, init.signal]) : timeout,
  };

  return secureFetch(
    url,
    options as RemoteInit,
  ) as unknown as Promise<Response>;
}

// Validate externally navigated URLs too. Server requests additionally pin the socket above.
export async function checkDestination(value: string) {
  const url = publicUrl(value);
  const { lookup } = await import("node:dns/promises");
  const addresses = await lookup(url.hostname, { all: true });
  if (!addresses.length || addresses.some((a) => !isPublic(a.address))) {
    throw Error("Non-public destination");
  }

  return url;
}
