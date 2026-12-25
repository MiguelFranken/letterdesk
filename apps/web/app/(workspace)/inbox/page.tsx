import { createRouterClient } from "@orpc/server";
import { QueryClient, dehydrate } from "@tanstack/react-query";
import { Suspense } from "react";

import { Inbox } from "@/components/inbox/live";
import { InboxPlaceholder } from "@/components/workspace/placeholders";
import { privateRouter } from "@/lib/api/inbox";
import { inboxOptions } from "@/lib/inbox/queries";
import { returnCookie } from "@/lib/settings/return-cookie";
import { requireIdentity } from "@/lib/workspace/session";

export const metadata = { title: "Inbox · Letterdesk" };

export default function Page() {
  return (
    <Suspense fallback={<InboxPlaceholder />}>
      <SessionInbox />
    </Suspense>
  );
}

async function SessionInbox() {
  const who = await requireIdentity();
  const cache = new QueryClient();
  const api = createRouterClient(privateRouter, {
    context: { who: { ...who, actor: "web:" + who.userId, scopes: [] } },
  });

  await cache.fetchInfiniteQuery(inboxOptions(api));

  return (
    <Inbox
      returnCookie={(await returnCookie()) ?? ""}
      key={who.tenant + who.team + who.userId}
      state={dehydrate(cache)}
      account={{ name: who.name, email: who.email, owner: who.owner }}
    />
  );
}
