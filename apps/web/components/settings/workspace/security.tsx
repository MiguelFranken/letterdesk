"use client";

import { useState, useTransition } from "react";

import type { SettingsClient } from "@/lib/api/settings";
import { Button } from "@letterdesk/ui/components/button";

import { SettingsPanel } from "../shared";

type Page = Awaited<ReturnType<SettingsClient["history"]>>;

const titles: Record<Page["entries"][number]["action"], string> = {
  "membership.add": "Member joined",
  "membership.change": "Membership changed",
  "membership.remove": "Member removed",
  "invite.create": "Invitation created",
  "invite.change": "Invitation updated",
  "invite.remove": "Invitation removed",
  "channel.create": "Channel created",
  "channel.change": "Channel updated",
  "channel.remove": "Channel removed",
  "key.create": "API key created",
  "key.change": "API key updated",
  "key.revoke": "API key revoked",
  "connector.create": "Connector created",
  "connector.change": "Connector updated",
  "connector.remove": "Connector removed",
  "consent.grant": "App access granted",
  "consent.change": "App access updated",
  "consent.revoke": "App access revoked",
  "access.denied": "Workspace access denied",
  "scope.denied": "Permission denied",
  "erasure.denied": "Deletion denied",
  "erasure.requested": "Workspace deletion requested",
  "support.requested": "Conversation deletion requested",
  "erasure.retry": "Deletion retried",
  "erasure.failed": "Deletion failed",
  "erasure.completed": "Deletion completed",
};

const date = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});

function Event({ entry }: { entry: Page["entries"][number] }) {
  return (
    <li className="space-y-1 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 className="font-medium">{titles[entry.action]}</h2>
        <time dateTime={entry.time} className="text-meta text-muted-foreground">
          {date.format(new Date(entry.time))} UTC
        </time>
      </div>
      <p className="first-letter:uppercase">
        {entry.outcome}
        {entry.reason && " · " + entry.reason.replaceAll("_", " ")}
        {entry.count !== null && " · " + entry.count + " affected"}
      </p>
      <details className="text-meta text-muted-foreground">
        <summary className="cursor-pointer first-letter:uppercase">
          {entry.actor} · {entry.actorRef.slice(0, 10)}
        </summary>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 wrap-anywhere [&_dd]:font-mono">
          <dt>Actor</dt>
          <dd>{entry.actorRef}</dd>
          <dt className="first-letter:uppercase">{entry.target}</dt>
          <dd>{entry.targetRef}</dd>
          <dt>Correlation</dt>
          <dd>{entry.correlationId}</dd>
          <dt>Event</dt>
          <dd>{entry.id}</dd>
        </dl>
      </details>
    </li>
  );
}

export default function SecurityHistory({
  initial,
  client,
}: {
  initial: Page;
  client: SettingsClient;
}) {
  const [page, setPage] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();

  function loadMore() {
    const { next, entries } = page;
    if (!next || busy) {
      return;
    }

    setFailed(false);
    start(async () => {
      try {
        const older = await client.history(next);
        setPage({ entries: [...entries, ...older.entries], next: older.next });
      } catch {
        setFailed(true);
      }
    });
  }

  return (
    <div className="space-y-4 text-ui">
      <SettingsPanel>
        {page.entries.length ? (
          <ol className="divide-y">
            {page.entries.map((entry) => (
              <Event key={entry.id} entry={entry} />
            ))}
          </ol>
        ) : (
          <p className="p-4 text-muted-foreground">No security events yet.</p>
        )}
      </SettingsPanel>
      {failed && <p role="alert">Couldn’t load older events. Try again.</p>}
      {page.next && (
        <Button variant="outline" disabled={busy} onClick={loadMore}>
          {busy ? "Loading…" : "Load older events"}
        </Button>
      )}
    </div>
  );
}
