import { useInfiniteQuery } from "@tanstack/react-query";
import type { ComponentProps } from "react";

import { History } from "@/components/conversation/history";
import { displayAddress } from "@/lib/inbox/mail";
import type { InboxClient } from "@/lib/inbox/queries";

type Props = ComponentProps<typeof History> & {
  client: InboxClient;
  names?: Record<string, string>;
};

export function ThreadHistory({ client, names, ...props }: Props) {
  const { current, thread, notes } = props;
  const { data, hasNextPage, fetchNextPage, isFetching, isError, refetch } =
    useInfiniteQuery({
      queryKey: ["conversation", current.thread, current.historyVersion],
      initialPageParam: undefined as string | undefined,
      queryFn: ({ pageParam, signal }) =>
        client.conversation(
          { thread: current.thread, cursor: pageParam },
          { signal },
        ),
      getNextPageParam: (page) => page.nextCursor,
      staleTime: Infinity,
      // Desk keys this component by thread. Keep the draft and scroll viewport
      // mounted while a newer version of the same history loads.
      placeholderData: (previous) => previous,
    });

  if (!data) {
    return (
      <div role="status" className="m-auto text-ui text-muted-foreground">
        {isError ? (
          <button type="button" onClick={() => void refetch()}>
            Retry loading conversation
          </button>
        ) : (
          "Loading conversation…"
        )}
      </div>
    );
  }

  const entries = data.pages.flatMap((page) =>
    page.messages.map((message) => ({
      ...message,
      senderLabel: displayAddress(message.sender, names),
      recipientLabel: displayAddress(message.recipient, names),
      senderPicture:
        message.sender === current.sender ? current.senderPicture : undefined,
    })),
  );

  const optimistic = thread.filter(
    (message) =>
      message.status === "pending" &&
      !entries.some((entry) => entry.id === message.id),
  );

  const saved = data.pages[0].notes;

  return (
    <History
      {...props}
      thread={[...optimistic, ...entries]}
      notes={[
        ...notes.filter((note) => !saved.some((row) => row.id === note.id)),
        ...saved,
      ]}
      earlier={
        hasNextPage && (
          <button
            type="button"
            className="mx-auto py-2 text-ui text-muted-foreground hover:text-body"
            disabled={isFetching}
            onClick={() => void fetchNextPage()}
          >
            {isError
              ? "Retry loading earlier messages"
              : "Load earlier messages"}
          </button>
        )
      }
    />
  );
}
