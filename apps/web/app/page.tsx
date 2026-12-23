import { createRouterClient } from "@orpc/server";
import { createTanstackQueryUtils } from "@orpc/tanstack-query";
import { QueryClient, dehydrate } from "@tanstack/react-query";
import { Suspense } from "react";

import { Gate } from "@/components/inbox/desk";
import { Inbox } from "@/components/inbox/live";
import { InboxPlaceholder } from "@/components/workspace/placeholders";
import { privateRouter } from "@/lib/api/inbox";
import { identity, currentSession } from "@/lib/workspace/session";

export default function Page() {
  return (
    <Suspense fallback={<InboxPlaceholder />}>
      <SessionInbox />
    </Suspense>
  );
}

async function SessionInbox() {
  const who = await identity();
  if (!who) {
    const user = (await currentSession())?.user;

    return (
      <Gate
        person={user ? { name: user.name, email: user.email } : undefined}
      />
    );
  }

  const cache = new QueryClient();
  const api = createTanstackQueryUtils(
    createRouterClient(privateRouter, {
      context: { who: { ...who, actor: "web:" + who.userId, scopes: [] } },
    }),
  );

  await cache.fetchQuery(api.inbox.queryOptions({ input: undefined }));

  return (
    <Inbox
      key={who.tenant + who.team + who.userId}
      state={dehydrate(cache)}
      account={{ name: who.name, email: who.email }}
    />
  );
}
