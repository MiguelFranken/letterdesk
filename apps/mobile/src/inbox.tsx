import { useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { LetterdeskClient } from "@letterdesk/api-client";
import { Button, Feedback, muted, panel, s } from "./ui";
import { Conversation } from "./conversation";
import type { Draft } from "./mail";

export function Inbox({
  api,
  demo,
  leave,
}: {
  api: LetterdeskClient;
  demo: boolean;
  leave: () => void;
}) {
  const [selected, open] = useState<string>();
  const [drafts] = useState(() => new Map<string, Draft>());
  const [filter, choose] = useState("Inbox");
  const [text, search] = useState("");
  const term = text.trim().toLowerCase();
  const tab = term ? "All" : filter;
  const query = useInfiniteQuery({
    queryKey: ["threads", tab],
    enabled: !selected,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.threads.list({
        cursor: pageParam,
        state: term ? undefined : tab === "Settled" ? "settled" : "open",
        needsReply: tab === "Needs reply" ? true : undefined,
      }),
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: 60000,
  });
  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  const items = [...new Map(rows.map((row) => [row.id, row])).values()].filter(
    (row) => row.subject.toLowerCase().includes(term),
  );
  return (
    <>
      <View style={[s.page, selected ? { display: "none" } : null]}>
        <View style={[s.pad, s.rule]}>
          <View style={s.row}>
            <Text style={s.tag}>
              {demo ? "SAMPLE  /  NO LIVE MAIL" : "LETTERDESK"}
            </Text>
            <Button label={demo ? "Exit sample" : "Account"} onPress={leave} />
          </View>
          <Text style={s.title}>{term ? "Search" : filter}</Text>
          <TextInput
            style={s.field}
            placeholderTextColor={muted}
            placeholder="Search subjects across all mail"
            accessibilityLabel="Search subjects"
            value={text}
            onChangeText={search}
            clearButtonMode="while-editing"
          />
          {!term && (
            <View style={s.row}>
              {["Inbox", "Needs reply", "Settled"].map((label) => (
                <Button
                  key={label}
                  primary={tab === label}
                  label={label}
                  onPress={() => choose(label)}
                />
              ))}
            </View>
          )}
        </View>
        <FlatList
          key={tab}
          data={items}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          onRefresh={() => query.refetch()}
          refreshing={query.isRefetching}
          ListHeaderComponent={
            <Feedback
              pending={query.isPending}
              error={query.error}
              retry={() =>
                query.isFetchNextPageError
                  ? query.fetchNextPage()
                  : query.refetch()
              }
            />
          }
          ListEmptyComponent={
            query.isSuccess ? (
              <Text style={[s.pad, s.meta]}>
                {term
                  ? "No matches in loaded mail."
                  : tab === "Settled"
                    ? "Settled conversations will appear here."
                    : "You’re all caught up."}
              </Text>
            ) : undefined
          }
          ListFooterComponent={
            query.hasNextPage ? (
              <Button
                label={
                  query.isFetchingNextPage
                    ? "Loading…"
                    : "Load more conversations"
                }
                disabled={query.isFetching}
                onPress={() => query.fetchNextPage()}
              />
            ) : undefined
          }
          renderItem={({ item }) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => open(item.id)}
              style={({ pressed }) => [
                s.pad,
                s.rule,
                pressed && { backgroundColor: panel },
              ]}
            >
              <View style={s.row}>
                <Text style={item.needsReply ? s.tag : s.meta}>
                  {drafts.has(item.id)
                    ? "Local draft"
                    : item.state === "settled"
                      ? "Settled"
                      : item.needsReply
                        ? "●  Needs reply"
                        : item.latestStatus}
                </Text>
                <Text style={s.meta}>
                  {new Date(item.lastActivityAt).toLocaleDateString()}
                </Text>
              </View>
              <Text style={s.subject} numberOfLines={2}>
                {item.subject || "(No subject)"}
              </Text>
            </Pressable>
          )}
        />
      </View>
      {selected && (
        <Conversation
          api={api}
          threadId={selected}
          demo={demo}
          drafts={drafts}
          back={() => open(undefined)}
        />
      )}
    </>
  );
}
