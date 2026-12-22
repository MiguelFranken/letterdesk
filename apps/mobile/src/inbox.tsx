import { useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { useInfiniteQuery } from "@tanstack/react-query";
import type { LetterdeskClient } from "@letterdesk/api-client";
import { Avatar, Button, Feedback, muted, panel, s } from "./ui";
import { Actions, Icon } from "./glass";
import { Drawers, type Side } from "./drawers";
import { Conversation } from "./conversation";
import type { Draft } from "./mail";
import type { Session } from "./session";
import { Agent, type Chat } from "./agent";

type Props = {
  api: LetterdeskClient;
  account: Session | "sample";
  leave: () => void;
};
function useThreads(
  api: LetterdeskClient,
  state: "open" | "settled",
  enabled: boolean,
  needsReply = false,
) {
  return useInfiniteQuery({
    queryKey: ["threads", state, needsReply],
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api.threads.list({
        cursor: pageParam,
        state,
        needsReply: needsReply || undefined,
      }),
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: 60000,
  });
}
function age(time: string) {
  const minutes = Math.floor((Date.now() - Date.parse(time)) / 60000);
  if (minutes < 1) return "now";
  if (minutes < 60) return minutes + "m";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h";
  return Math.floor(minutes / 1440) + "d";
}
function Rows({
  query,
  term,
  selected,
  select,
  drafts,
}: {
  query: ReturnType<typeof useThreads>;
  term: string;
  selected?: string;
  select: (id: string) => void;
  drafts: Map<string, Draft>;
}) {
  const rows = query.data?.pages.flatMap((page) => page.items) ?? [];
  const items = [...new Map(rows.map((row) => [row.id, row])).values()].filter(
    (row) => [row.starter, row.subject].join(" ").toLowerCase().includes(term),
  );
  return (
    <FlatList
      style={{ flex: 1 }}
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
            query.isFetchNextPageError ? query.fetchNextPage() : query.refetch()
          }
        />
      }
      ListEmptyComponent={
        query.isSuccess ? (
          <Text style={[s.pad, s.meta]}>
            {term ? "No matches in loaded mail." : "No conversations here."}
          </Text>
        ) : undefined
      }
      ListFooterComponent={
        query.hasNextPage ? (
          <Button
            label="Load more"
            disabled={query.isFetching}
            onPress={() => query.fetchNextPage()}
          />
        ) : undefined
      }
      renderItem={({ item }) => {
        const sender = item.starter || item.subject || "No subject";
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: item.id === selected }}
            onPress={() => select(item.id)}
            style={({ pressed }) => [
              {
                marginHorizontal: 10,
                paddingHorizontal: 10,
                paddingVertical: 13,
                borderRadius: 16,
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
              },
              (pressed || item.id === selected) && { backgroundColor: panel },
            ]}
          >
            <Avatar sender={sender} />
            <View style={{ flex: 1, gap: 3 }}>
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <Text
                  style={{
                    ...s.body,
                    flex: 1,
                    fontSize: 16,
                    lineHeight: 21,
                    fontWeight: "600",
                  }}
                  numberOfLines={1}
                >
                  {sender}
                </Text>
                <Text
                  style={[
                    s.meta,
                    { fontSize: 12, fontVariant: ["tabular-nums"] },
                  ]}
                >
                  {age(item.lastActivityAt)}
                </Text>
              </View>
              <Text numberOfLines={1} style={s.meta}>
                {item.needsReply && (
                  <Text accessibilityLabel="Needs reply" style={s.tag}>
                    ●{" "}
                  </Text>
                )}
                {drafts.has(item.id)
                  ? "Draft · "
                  : item.latestStatus === "failed"
                    ? "Failed · "
                    : ""}
                {item.starter
                  ? item.subject || "(No subject)"
                  : item.latestStatus}
              </Text>
            </View>
          </Pressable>
        );
      }}
    />
  );
}
export function Inbox({ api, account, leave }: Props) {
  const [chosen, select] = useState<string>();
  const [side, setSide] = useState<Side>(1);
  const [expanded, toggle] = useState(false);
  const [searching, search] = useState(false);
  const [text, type] = useState("");
  const [needs, filter] = useState(false);
  const [drafts, setDrafts] = useState(new Map<string, Draft>());
  const [chats] = useState(() => new Map<string, Chat>());
  const term = text.trim().toLowerCase();
  const open = useThreads(api, "open", true, needs && !term);
  const settled = useThreads(api, "settled", expanded || !!term);
  const selected = chosen ?? open.data?.pages[0]?.items[0]?.id;
  function show(next: Side) {
    if (!chosen && selected) select(selected);
    setSide(next);
  }
  const shared = {
    drafts,
    term,
    selected,
    select: (id: string) => {
      select(id);
      setSide(0);
    },
  };
  function change(draft?: Draft) {
    if (!selected) return;
    setDrafts((prev) => {
      const next = new Map(prev);
      if (draft) next.set(selected, draft);
      else next.delete(selected);
      return next;
    });
  }
  const menu = (
    <View style={{ flex: 1, paddingTop: 6 }}>
      <View
        style={{
          paddingHorizontal: 16,
          flexDirection: "row",
          gap: 6,
          alignItems: "center",
        }}
      >
        <Text style={[s.title, { flex: 1, fontSize: 26 }]}>Inbox</Text>
        <Icon
          name={searching ? "xmark" : "magnifyingglass"}
          label={searching ? "Close search" : "Search"}
          onPress={() => {
            search(!searching);
            type("");
          }}
        />
        <Actions
          label="Inbox options"
          name="ellipsis"
          items={[
            {
              label: needs ? "All open mail" : "Needs reply",
              name: needs ? "tray" : "arrowshape.turn.up.left",
              onPress: () => filter(!needs),
            },
            {
              label: account === "sample" ? "Exit sample" : "Account",
              name: "person.crop.circle",
              onPress: leave,
            },
            {
              label: "Close inbox",
              name: "sidebar.left",
              onPress: () => show(0),
            },
          ]}
        />
      </View>
      {searching ? (
        <TextInput
          style={[s.field, { margin: 14 }]}
          autoFocus
          placeholderTextColor={muted}
          placeholder="Sender or subject"
          accessibilityLabel="Search all mail"
          value={text}
          onChangeText={type}
          clearButtonMode="while-editing"
        />
      ) : needs ? (
        <Button label="Needs reply ×" onPress={() => filter(false)} />
      ) : (
        <View style={{ height: 10 }} />
      )}
      <Rows query={open} {...shared} />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: expanded || !!term }}
        onPress={() => {
          if (term) type("");
          toggle(!expanded && !term);
        }}
        style={[s.row, { paddingHorizontal: 22, minHeight: 56 }]}
      >
        <Text style={[s.meta, { fontWeight: "600", fontSize: 16 }]}>
          Settled
        </Text>
        <Text style={[s.meta, { fontSize: 22 }]}>
          {expanded || term ? "⌄" : "›"}
        </Text>
      </Pressable>
      {(expanded || !!term) && <Rows query={settled} {...shared} />}
    </View>
  );
  return (
    <Drawers
      side={side}
      show={show}
      menu={menu}
      agent={
        selected ? (
          <Agent
            key={selected}
            thread={selected}
            account={account}
            chats={chats}
            change={change}
            draft={drafts.get(selected)}
            close={() => show(0)}
          />
        ) : null
      }
    >
      {selected ? (
        <Conversation
          key={selected}
          api={api}
          threadId={selected}
          demo={account === "sample"}
          draft={drafts.get(selected)}
          change={change}
          menu={() => {
            select(selected);
            show(1);
          }}
          agent={() => {
            select(selected);
            show(-1);
          }}
        />
      ) : (
        <>
          <View style={{ padding: 14, alignItems: "flex-start" }}>
            <Icon
              label="Inbox"
              name="line.3.horizontal"
              onPress={() => show(1)}
            />
          </View>
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              gap: 12,
            }}
          >
            <Text style={s.subject}>Letterdesk</Text>
            <Button label="Open inbox" onPress={() => show(1)} />
          </View>
        </>
      )}
    </Drawers>
  );
}
