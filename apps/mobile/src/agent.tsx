import { type ComponentRef, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { fetch } from "expo/fetch";
import { randomUUID } from "expo-crypto";
import { Glass, Icon } from "./glass";
import { Button, ink, muted, panel, s } from "./ui";
import { local } from "./origin";
import type { Session } from "./session";
import type { Draft, Message } from "./mail";

type Turn = { request: string; reply: string; kind?: "reply" };
export type Chat = { text: string; turns: Turn[] };
type Props = {
  thread: string;
  account: Session | "sample";
  draft?: Draft;
  chats: Map<string, Chat>;
  close: () => void;
  change: (draft: Draft) => void;
};

export function Agent({ thread, account, draft, chats, close, change }: Props) {
  const cache = useQueryClient();
  const [chat, set] = useState<Chat>(
    () => chats.get(thread) ?? { text: "", turns: [] },
  );
  const [pending, wait] = useState(false);
  const [error, warn] = useState("");
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const preview = local || account === "sample";
  function update(next: Chat) {
    chats.set(thread, next);
    set(next);
  }
  function latest() {
    const data = cache.getQueryData<InfiniteData<{ items: Message[] }>>([
      "messages",
      thread,
    ]);
    return data?.pages
      .flatMap((page) => page.items)
      .find((m) => m.status !== "failed");
  }
  function insert(text: string) {
    const source = latest();
    if (source?.status !== "received") {
      warn("There is no unanswered message to reply to.");
      return;
    }
    const apply = () => {
      change({ text, sourceId: source.id, requestId: randomUUID() });
      close();
    };
    if (draft?.text)
      Alert.alert("Replace your current reply?", undefined, [
        { text: "Cancel", style: "cancel" },
        { text: "Replace", onPress: apply },
      ]);
    else apply();
  }
  async function ask(request: string) {
    if (pending || !request) return;
    warn("");
    const abort = new AbortController();
    controller.current = abort;
    const timer = setTimeout(() => abort.abort(), 85000);
    wait(true);
    try {
      let turn: Turn;
      if (local || account === "sample") {
        const message = latest();
        if (!message) {
          warn("Open a message first.");
          return;
        }
        turn =
          request === "Draft a reply"
            ? {
                request,
                kind: "reply",
                reply:
                  "Hello,\n\nThanks for getting in touch about “" +
                  message.subject +
                  "”. I’ll check the details and get back to you shortly.\n\nBest wishes",
              }
            : {
                request,
                reply:
                  message.sender +
                  " · " +
                  message.subject +
                  "\n\n" +
                  message.body.slice(0, 320),
              };
      } else {
        const { origin, cookie } = account;
        const response = await fetch(origin + "/api/draft", {
          method: "POST",
          credentials: "omit",
          redirect: "error",
          headers: {
            origin,
            cookie,
            "content-type": "application/json",
            accept: "application/json",
          },
          signal: abort.signal,
          body: JSON.stringify({
            thread,
            demo: false,
            request,
            currentDraft: draft?.text,
            zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            history: chat.turns.slice(-4).map((t) => ({
              request: t.request,
              reply: t.reply.slice(0, 6000),
            })),
          }),
        });
        if (!response.ok) {
          warn(
            response.status === 503
              ? "Agent unavailable. Check your workspace configuration."
              : response.status === 429
                ? "Try again in a minute."
                : response.status === 401
                  ? "Sign in again to continue."
                  : "Could not reach the agent. Try again.",
          );
          return;
        }
        const result = await response.json();
        if (typeof result.reply !== "string") {
          warn("Continue in the web app to review this request.");
          return;
        }
        turn = { request, reply: result.reply, kind: result.kind };
      }
      update({ text: "", turns: [...chat.turns, turn] });
    } catch {
      warn("The request did not finish. Try again.");
    } finally {
      clearTimeout(timer);
      wait(false);
    }
  }
  return (
    <View style={{ flex: 1, padding: 14, gap: 12 }}>
      <View style={s.row}>
        <Icon name="xmark" label="Close agent" onPress={close} />
        <Text style={s.subject}>Agent</Text>
        <View style={{ width: 48 }} />
      </View>
      <ScrollView
        ref={scroll}
        onContentSizeChange={() => scroll.current?.scrollToEnd()}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, gap: 18, padding: 6 }}
      >
        {!chat.turns.length && (
          <View
            style={{
              flex: 1,
              justifyContent: "center",
              alignItems: "center",
              gap: 12,
            }}
          >
            <Text style={s.subject}>
              {preview ? "Agent preview" : "How can I help?"}
            </Text>
            <Text style={[s.meta, { textAlign: "center", marginBottom: 12 }]}>
              {preview
                ? "Try a sample response using this conversation. No AI service is connected."
                : "Ask about this conversation or work on a reply together."}
            </Text>
          </View>
        )}
        {chat.turns.map((turn, i) => (
          <View key={i} style={{ gap: 14 }}>
            <Text
              style={[
                s.body,
                {
                  alignSelf: "flex-end",
                  backgroundColor: panel,
                  borderRadius: 18,
                  padding: 12,
                },
              ]}
            >
              {turn.request}
            </Text>
            <Text selectable style={s.body}>
              {turn.reply}
            </Text>
            {turn.kind === "reply" && (
              <Button label="Use in reply" onPress={() => insert(turn.reply)} />
            )}
          </View>
        ))}
        {pending && <ActivityIndicator />}
      </ScrollView>
      {!!error && <Text style={s.meta}>{error}</Text>}
      {(preview || !chat.turns.length) && (
        <View style={{ gap: 10 }}>
          {[
            preview ? "Show latest message" : "Summarize this thread",
            "Draft a reply",
          ].map((label) => (
            <Button
              key={label}
              label={label}
              disabled={pending}
              onPress={() => ask(label)}
            />
          ))}
        </View>
      )}
      {!preview && (
        <Glass>
          <TextInput
            style={{
              flex: 1,
              paddingLeft: 14,
              paddingVertical: 13,
              fontSize: 17,
              minHeight: 48,
              maxHeight: 120,
              color: ink,
            }}
            accessibilityLabel="Ask agent"
            placeholder="Ask agent"
            placeholderTextColor={muted}
            maxLength={2000}
            multiline
            editable={!pending}
            value={chat.text}
            onChangeText={(text) => update({ ...chat, text })}
          />
          <Icon
            primary
            name="arrow.up"
            label="Ask agent"
            disabled={pending || !chat.text.trim()}
            onPress={() => ask(chat.text.trim())}
          />
        </Glass>
      )}
    </View>
  );
}
