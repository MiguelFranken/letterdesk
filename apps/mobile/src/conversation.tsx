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
import { Icon, Actions, Glass } from "./glass";
import { Avatar, Button, Feedback, muted, panel, problem, s, ink } from "./ui";

type Props = {
  threadId: string;
  api: LetterdeskClient;
  demo: boolean;
  menu: () => void;
  agent: () => void;
  draft?: Draft;
  change: (draft?: Draft) => void;
};
export function Conversation({
  threadId,
  api,
  demo,
  menu,
  agent,
  draft,
  change,
}: Props) {
  const [composerHeight, measure] = useState(82);
  const cache = useQueryClient();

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
    change(next);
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
  const floating = !!source && !stale && !notice;
  const settled = thread?.state === "settled";
  const subject = thread?.subject || rows[0]?.subject || "(No subject)";
  function send() {
    Alert.alert(demo ? "Simulate reply?" : "Send email?", source?.sender, [
      { text: "Cancel", style: "cancel" },
      { text: "Send", onPress: () => action.mutate("reply") },
    ]);
  }
  return (
    <View style={s.page}>
      <View
        style={{
          flexDirection: "row",
          gap: 6,
          alignItems: "center",
          paddingHorizontal: 12,
          paddingVertical: 6,
        }}
      >
        <Icon
          label="Inbox"
          name="line.3.horizontal"
          onPress={menu}
          disabled={busy}
        />
        <View style={{ flex: 1, paddingHorizontal: 4 }}>
          <Text
            numberOfLines={1}
            style={{ color: ink, fontWeight: "600", fontSize: 16 }}
          >
            {subject}
          </Text>
          <Text numberOfLines={1} style={[s.meta, { fontSize: 13 }]}>
            {demo ? "Sample · " : ""}
            {settled ? "Settled" : source?.sender || rows[0]?.recipient}
          </Text>
        </View>
        <Icon
          name={settled ? "arrow.uturn.backward" : "checkmark.circle"}
          label={settled ? "Reopen" : "Settle"}
          disabled={!thread || busy}
          onPress={() => action.mutate("settle")}
        />
        <Icon
          name="sparkles"
          label="Open agent"
          onPress={agent}
          disabled={busy}
        />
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
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 20,
          paddingBottom: floating ? composerHeight + 12 : 20,
          gap: 26,
        }}
        ListHeaderComponent={
          <Text
            selectable
            style={[s.title, { fontSize: 25, letterSpacing: -0.6 }]}
          >
            {subject}
          </Text>
        }
        ListEmptyComponent={
          messages.isSuccess ? (
            <Text style={s.meta}>No messages yet.</Text>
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
        renderItem={({ item }) => {
          const received = item.status === "received";
          return (
            <View
              style={{ gap: 12, alignItems: received ? "stretch" : "flex-end" }}
            >
              {received && (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <Avatar sender={item.sender} />
                  <View style={{ flex: 1 }}>
                    <Text
                      selectable
                      style={[s.body, { fontWeight: "600", fontSize: 15 }]}
                    >
                      {item.sender}
                    </Text>
                    <Text selectable style={s.meta}>
                      To {item.recipient}
                    </Text>
                  </View>
                </View>
              )}
              <Text
                selectable
                style={[
                  s.body,
                  !received && {
                    backgroundColor: panel,
                    borderRadius: 22,
                    padding: 16,
                    maxWidth: "90%",
                  },
                ]}
              >
                {item.body}
              </Text>
              <Text style={[s.meta, { fontSize: 13 }]}>
                {received
                  ? ""
                  : "To " + item.recipient + " · " + item.status + " · "}
                {new Date(item.createdAt).toLocaleString(undefined, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </Text>
            </View>
          );
        }}
      />
      {!!notice && <Text style={[s.meta, { padding: 12 }]}>{notice}</Text>}
      {(source || draft) && (
        <View
          pointerEvents="box-none"
          onLayout={(e) => measure(e.nativeEvent.layout.height)}
          style={[
            { padding: 12 },
            floating && { position: "absolute", bottom: 0, left: 0, right: 0 },
          ]}
        >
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
            <Glass>
              <Actions
                label="Reply options"
                name="plus"
                items={[
                  {
                    label: "Save team draft",
                    name: "doc",
                    disabled,
                    onPress: () => action.mutate("draft"),
                  },
                  {
                    label: "Ask agent",
                    name: "sparkles",
                    onPress: agent,
                    disabled: busy,
                  },
                ]}
              />
              <TextInput
                multiline
                editable={!busy}
                maxLength={30000}
                style={{
                  flex: 1,
                  minHeight: 48,
                  maxHeight: 142,
                  fontSize: 17,
                  color: ink,
                  paddingVertical: 13,
                }}
                placeholderTextColor={muted}
                accessibilityLabel="Reply"
                placeholder={demo ? "Sample reply" : "Write a reply"}
                value={draft?.text ?? ""}
                onChangeText={edit}
              />
              <Icon
                primary
                name="arrow.up"
                label={demo ? "Simulate send" : "Send reply"}
                disabled={disabled}
                onPress={send}
              />
            </Glass>
          )}
        </View>
      )}
    </View>
  );
}
