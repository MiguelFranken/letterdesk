"use client";

import { Brand } from "@/components/workspace/controls";
import { Button } from "@letterdesk/ui/components/button";

export default function InboxError({ retry }: { retry: () => void }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 p-6">
      <Brand />
      <h1 role="alert" className="text-xl font-heading">
        We couldn’t load your inbox.
      </h1>
      <Button onClick={retry}>Try again</Button>
    </main>
  );
}
