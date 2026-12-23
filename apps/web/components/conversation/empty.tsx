import { Check, Mail, LockKeyhole, SearchX } from "lucide-react";

export function EmptyConversation({
  filtering,
  allSettled,
  query,
  automatic,
  connected,
}: {
  filtering: boolean;
  allSettled: boolean;
  query: string;
  automatic: boolean;
  connected: boolean;
}) {
  const Icon = allSettled
    ? Check
    : query || filtering
      ? SearchX
      : connected || automatic
        ? Mail
        : LockKeyhole;

  return (
    <div className="m-auto flex max-w-sm flex-col items-center gap-2 p-6 text-center">
      <Icon size={22} className="mb-2 text-muted-foreground" />
      <h2 className="text-base font-heading">
        {allSettled
          ? "All conversations settled"
          : query || filtering
            ? "No matching conversations"
            : connected || automatic
              ? "Your inbox is clear"
              : "Inbox unavailable"}
      </h2>
      <p className="text-ui text-muted-foreground">
        {allSettled
          ? "Open Settled to review or reopen a conversation."
          : filtering
            ? "Try changing or clearing your filters."
            : query
              ? "Try another sender, subject or phrase."
              : automatic
                ? "New messages will appear here."
                : connected
                  ? "Sync mail to check for new conversations."
                  : "Ask your workspace administrator to connect this inbox."}
      </p>
    </div>
  );
}
