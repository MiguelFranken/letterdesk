import { createHash } from "node:crypto";

import { NextResponse } from "next/server";

import { currentSession } from "@/lib/workspace/session";

// Only a display hint for the next inbox load. It never grants access or
// carries OAuth credentials. A different browser session must not consume it.
export async function returnCookie() {
  const session = await currentSession();
  if (!session) {
    return null;
  }

  const id = createHash("sha256")
    .update(session.session.id)
    .digest("base64url");

  return "letterdesk-return-" + id;
}

export const returnOptions = {
  path: "/inbox",
  maxAge: 60,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
} as const;

export async function settingsReturn(
  provider: "instagram" | "mcp",
  status: string,
) {
  return inboxRedirect(provider + "." + status);
}

export async function inboxRedirect(hint?: string) {
  const name = await returnCookie();
  const response = new NextResponse(null, {
    status: 303,
    headers: {
      location: name ? "/inbox" : "/login",
      "referrer-policy": "no-referrer",
      "cache-control": "no-store",
    },
  });

  if (name && hint) {
    response.cookies.set(name, hint, returnOptions);
  }

  return response;
}
