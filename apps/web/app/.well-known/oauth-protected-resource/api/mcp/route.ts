import { agentScopes } from "@letterdesk/api-contract";
import { resource } from "@/lib/api/access";
export function GET() {
  return Response.json({
    resource: resource(),
    authorization_servers: [new URL("/api/auth", resource()).href],
    scopes_supported: [...agentScopes, "offline_access"],
    bearer_methods_supported: ["header"],
  });
}
