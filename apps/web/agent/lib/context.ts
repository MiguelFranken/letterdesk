import { z } from "zod";

export const agentScope = z.object({
  userId: z.string().optional(),
  tenant: z.string().optional(),
  server: z.string().optional(),
  thread: z.string().nullable().optional(),
  run: z.string().optional(),
  hasDraft: z.boolean().optional(),
});

export async function context(scope: unknown, operation?: unknown) {
  if (typeof scope !== "string") {
    throw Error("Missing draft scope");
  }

  const response = await fetch(
    new URL("/api/agent-context", process.env.BETTER_AUTH_URL),
    {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      headers: {
        authorization: "Bearer " + process.env.LETTERDESK_EVE_SECRET,
        "content-type": "application/json",
      },
      body: JSON.stringify({ scope, operation }),
      signal: AbortSignal.timeout(operation ? 18_000 : 8000),
    },
  );

  if (!response.ok) {
    throw Error("Agent context unavailable");
  }

  const data: unknown = await response.json();

  return data;
}
