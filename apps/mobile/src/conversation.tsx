import { useState } from "react";
import { Alert, FlatList, Text, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { LetterdeskClient } from "@letterdesk/api-client";
import { history, type Draft } from "./mail";
import { Button, Feedback, muted, panel, problem, s } from "./ui";

type Props = {
  threadId: string;
  api: LetterdeskClient;
  demo: boolean;
  back: () => void;
  drafts: Map<string, Draft>;
};
export function Conversation({ threadId, api, demo, back, drafts }: Props) {
  const cache = useQueryClient();
  const [draft, setDraft] = useState(drafts.get(threadId));
  const [notice, report] = useState("");
  const detail = useQuery({
    queryKey: ["thread", threadId],
    queryFn: () => api.threads.get({ threadId }),
  });
  const thread = detail.data;
  const messages = useInfiniteQuery({
    queryKey: ["messages", threadId],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.messages.list({ threadId, cursor: pageParam }),
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: (q) =>
      q.state.data?.pages[0]?.items[0]?.status === "pending" ? 10000 : false,
  });
  const rows = history(
    messages.data?.pages.flatMap((page) => page.items) ?? [],
  );
  const latest = rows.find((m) => m.status !== "failed");
  const source = latest?.status === "received" ? latest : undefined;
  function refresh() {
    void detail.refetch();
    void messages.refetch();
  }
  function edit(text: string) {
    const next =
      text && source
        ? { sourceId: source.id, text, requestId: randomUUID() }
        : undefined;
    if (next) drafts.set(threadId, next);
    else drafts.delete(threadId);
    setDraft(next);
    report("");
  }
  const action = useMutation({
    mutationFn: async (kind: "settle" | "draft" | "reply") => {
      if (kind === "settle" && thread) {
        await api.threads.setSettled({
          threadId,
          receivedDigest: thread.receivedDigest,
          settled: thread.state === "open",
        });
        return thread.state === "open" ? "Settled" : "Reopened";
      }
      if (!draft || draft.sourceId !== source?.id) throw Error();
      const input = { threadId, ...draft };
      if (kind === "draft") {
        await api.drafts.create(input);
        return demo ? "Sample draft saved" : "Draft saved for team review";
      }
      const result = await api.messages.reply(input);
      return demo
        ? "Sample reply sent"
        : result.status === "sent"
          ? "Sent"
          : "Queued • check delivery below";
    },
    onMutate: () => report(""),
    onSuccess: async (message, kind) => {
      if (kind !== "settle") edit("");
      report(message);
      await cache.invalidateQueries();
    },
    onError: (error) => {
      report(problem(error));
      refresh();
    },
  });
  const busy = action.isPending;
  const stale = draft && draft.sourceId !== source?.id;
  const disabled = busy || !draft?.text.trim() || !!stale || !!messages.error;
  return (
    <View style={s.page}>
      <View style={[s.row, s.rule, { paddingHorizontal: 10 }]}>
        <Button label="‹ Back" onPress={back} disabled={busy} />
        {demo && <Text style={s.tag}>SAMPLE</Text>}
        {thread && (
          <Button
            label={thread.state === "open" ? "Settle" : "Reopen"}
            disabled={busy}
            onPress={() => action.mutate("settle")}
          />
        )}
      </View>
      <Feedback
        pending={detail.isPending || messages.isPending}
        error={detail.error || messages.error}
        retry={() =>
          messages.isFetchNextPageError ? messages.fetchNextPage() : refresh()
        }
      />
      <FlatList
        style={{ flex: 1 }}
        data={rows}
        keyboardDismissMode="interactive"
        onRefresh={refresh}
        refreshing={messages.isRefetching || detail.isRefetching}
        ListHeaderComponent={
          <Text style={[s.pad, s.subject]} selectable>
            {thread?.subject || "(No subject)"}
          </Text>
        }
        ListEmptyComponent={
          messages.isSuccess ? (
            <Text style={[s.meta, s.pad]}>No messages yet.</Text>
          ) : undefined
        }
        ListFooterComponent={
          messages.hasNextPage ? (
            <Button
              label={
                rows.at(-1)?.truncated ? "Continue message" : "Older messages"
              }
              disabled={messages.isFetching}
              onPress={() => messages.fetchNextPage()}
            />
          ) : undefined
        }
        renderItem={({ item }) => (
          <View
            style={[
              s.pad,
              s.rule,
              item.status === "received"
                ? { marginRight: 16 }
                : { marginLeft: 16, backgroundColor: panel, borderRadius: 14 },
            ]}
          >
            <Text selectable style={s.tag}>
              {item.sender}
            </Text>
            <Text selectable style={s.meta}>
              To {item.recipient} · {item.status} ·{" "}
              {new Date(item.createdAt).toLocaleString()}
            </Text>
            <Text selectable style={s.body}>
              {item.body}
            </Text>
          </View>
        )}
      />
      {!!notice && <Text style={[s.meta, { padding: 12 }]}>{notice}</Text>}
      {source || draft ? (
        <View style={{ padding: 12, gap: 8 }}>
          {stale ? (
            <View>
              <Text style={s.meta}>
                This draft belongs to an earlier message. Copy it before
                discarding.
              </Text>
              <Text selectable numberOfLines={4} style={s.body}>
                {draft.text}
              </Text>
              <Button label="Discard local draft" onPress={() => edit("")} />
            </View>
          ) : (
            <>
              <TextInput
                multiline
                editable={!busy}
                maxLength={30000}
                style={[s.field, { maxHeight: 130 }]}
                placeholderTextColor={muted}
                accessibilityLabel="Reply"
                placeholder={"Reply to " + source?.sender}
                value={draft?.text ?? ""}
                onChangeText={edit}
              />
              <View style={s.row}>
                <Button
                  label="Save team draft"
                  disabled={disabled}
                  onPress={() => action.mutate("draft")}
                />
                <Button
                  primary
                  label={demo ? "Simulate send" : "Send reply"}
                  disabled={disabled}
                  onPress={() =>
                    Alert.alert(
                      demo ? "Simulate reply?" : "Send email?",
                      source?.sender,
                      [
                        { text: "Cancel", style: "cancel" },
                        { text: "Send", onPress: () => action.mutate("reply") },
                      ],
                    )
                  }
                />
              </View>
            </>
          )}
        </View>
      ) : undefined}
    </View>
  );
}
