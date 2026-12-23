import { connection } from "next/server";

import { resource } from "@/lib/api/access";
import { agentScopes } from "@letterdesk/api-contract";

export async function GET() {
  await connection();

  return Response.json({
    resource: resource(),
    authorization_servers: [new URL("/api/auth", resource()).href],
    scopes_supported: [...agentScopes, "offline_access"],
    bearer_methods_supported: ["header"],
  });
}
