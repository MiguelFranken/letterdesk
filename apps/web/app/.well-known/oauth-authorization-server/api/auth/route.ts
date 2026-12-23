import { oauthProviderAuthServerMetadata } from "@better-auth/oauth-provider";
import { connection } from "next/server";

import { unconfiguredPreview } from "@/lib/api/origin";
import { auth } from "@/lib/workspace/session";

export async function GET(req: Request) {
  await connection();
  if (unconfiguredPreview()) {
    return new Response(null, { status: 503 });
  }

  return oauthProviderAuthServerMetadata(auth())(req);
}
