import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import {
  callbackPath,
  finishLogin,
  loginCookie,
} from "@/lib/channels/instagram-login";
import { settingsReturn } from "@/lib/settings/return-cookie";
import { asOwner } from "@/lib/workspace/audit";
import { identity } from "@/lib/workspace/session";

export async function GET(request: Request) {
  const who = await identity();
  const jar = await cookies();
  const cookie = jar.get(loginCookie)?.value;
  jar.delete({ name: loginCookie, path: callbackPath });

  let status = "failed";
  if (who?.owner && cookie) {
    try {
      status = await asOwner(who, () =>
        finishLogin(who, cookie, new URL(request.url).searchParams),
      );

      if (status === "connected") {
        revalidatePath("/inbox");
      }
    } catch {
      // Neither OAuth parameters nor provider errors belong in the redirect.
      status = "failed";
    }
  }

  return settingsReturn("instagram", status);
}
