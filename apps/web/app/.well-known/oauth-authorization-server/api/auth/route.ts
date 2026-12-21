import { unconfiguredPreview } from "@/lib/api/origin";
import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/session";
export function GET(req: Request) {
  if (unconfiguredPreview()) return new Response(null, { status: 503 });
  return oauthProviderAuthServerMetadata(auth())(req);
}
