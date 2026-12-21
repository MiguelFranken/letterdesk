import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { auth } from "@/lib/session";
export function GET(req: Request) {
  return oauthProviderAuthServerMetadata(auth())(req);
}
