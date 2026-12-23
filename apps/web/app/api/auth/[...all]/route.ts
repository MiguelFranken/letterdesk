import { z } from "zod";

import { authUrl, unconfiguredPreview } from "@/lib/api/origin";
import { auth } from "@/lib/workspace/session";

// Enable only the flows the workspace exposes.
export async function GET(request: Request) {
  if (unconfiguredPreview()) {
    return new Response(null, { status: 503 });
  }

  if (new URL(request.url).pathname !== "/api/auth/oauth2/authorize") {
    return new Response(null, { status: 404 });
  }

  const url = new URL(request.url);
  if (!url.searchParams.get("scope")) {
    url.searchParams.set("scope", "threads:read");
  }

  if (!url.searchParams.has("resource")) {
    url.searchParams.set(
      "resource",
      new URL("/api/mcp", process.env.BETTER_AUTH_URL).href,
    );
  }

  return auth().handler(new Request(url, request));
}

export async function POST(request: Request) {
  if (unconfiguredPreview()) {
    return new Response(null, { status: 503 });
  }

  const url = new URL(request.url);
  if (
    [
      "/api/auth/oauth2/register",
      "/api/auth/oauth2/token",
      "/api/auth/oauth2/revoke",
    ].includes(url.pathname)
  ) {
    const headers = new Headers(request.headers);
    headers.delete("cookie");

    return auth().handler(new Request(request, { headers }));
  }

  if (
    ![
      "/api/auth/oauth2/consent",
      "/api/auth/sign-in/email",
      "/api/auth/sign-up/email",
      "/api/auth/sign-out",
      "/api/auth/change-password",
    ].includes(url.pathname)
  ) {
    return new Response(null, { status: 404 });
  }

  if (request.headers.get("origin") !== new URL(authUrl()).origin) {
    return new Response(null, { status: 403 });
  }

  if (url.pathname.endsWith("/sign-up/email")) {
    const body: unknown = await request
      .clone()
      .json()
      .catch(() => null);

    const signup = z.object({
      name: z
        .string()
        .max(100)
        .refine((value) => value.trim().length > 0),
      email: z.string().max(254),
    });

    if (!signup.safeParse(body).success) {
      return new Response(null, { status: 400 });
    }
  }

  return auth().handler(request);
}
