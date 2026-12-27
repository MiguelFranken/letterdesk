import { authUrl } from "@/lib/api/origin";
import { instagram } from "@/lib/channels/instagram";
import { available } from "@/lib/channels/instagram-login";
import { readChannel } from "@/lib/channels/resend";
import type { requireIdentity } from "@/lib/workspace/session";

export async function channelSettings(
  who: Awaited<ReturnType<typeof requireIdentity>>,
) {
  const [mail, direct] = await Promise.all([
    who.owner ? readChannel(who.tenant) : null,
    who.owner ? instagram.readChannel(who.tenant) : null,
  ]);

  // Channel rows contain decrypted credentials. Only expose display fields.
  return {
    owner: who.owner,
    workspace: who.workspace,
    tenant: who.tenant,
    base: authUrl(),
    ready: who.owner && available(),
    names: { resend: mail?.displayName, instagram: direct?.displayName },
    enabled: { resend: !!mail?.enabled, instagram: !!direct?.enabled },
    signature: mail?.signature ?? null,
    resend: mail?.summary ?? null,
    instagram: direct?.summary ?? null,
  };
}
