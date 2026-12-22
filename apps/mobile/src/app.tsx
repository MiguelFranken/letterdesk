import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  KeyboardAvoidingView,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import {
  QueryClient,
  QueryClientProvider,
  focusManager,
} from "@tanstack/react-query";
import {
  client,
  forget,
  login,
  logout,
  restore,
  type Session,
} from "./session";
import { sample } from "./mail";
import { Inbox } from "./inbox";
import { Button, muted, s } from "./ui";

type Account = Session | "sample";
export function App() {
  const [account, set] = useState<Account | null>();
  const [notice, warn] = useState("");
  useEffect(() => {
    restore()
      .then(set)
      .catch(() => {
        warn("Could not restore your session. Sign in again.");
        set(null);
      });
    const listener = AppState.addEventListener("change", (state) =>
      focusManager.setFocused(state === "active"),
    );
    return () => listener.remove();
  }, []);
  async function exit(expired = false) {
    if (account && account !== "sample") {
      try {
        await forget();
      } catch {
        Alert.alert("Could not clear the session. Try again.");
        return;
      }
      if (!expired)
        void logout(account).catch(() =>
          Alert.alert(
            "Signed out locally",
            "The server session could not be revoked.",
          ),
        );
    }
    warn(
      expired
        ? "Session expired or workspace missing. Finish setup on the web and sign in again."
        : "",
    );
    set(null);
  }
  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.page}>
        <KeyboardAvoidingView behavior="padding" style={s.page}>
          {account === undefined ? (
            <ActivityIndicator style={{ flex: 1 }} />
          ) : account ? (
            <Mailbox account={account} exit={exit} />
          ) : (
            <Welcome enter={set} notice={notice} />
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
function Mailbox({
  account,
  exit,
}: {
  account: Account;
  exit: (expired?: boolean) => Promise<void>;
}) {
  const [cache] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: 10000 } },
      }),
  );
  const closing = useRef(false);
  function close(expired = false) {
    if (closing.current) return;
    closing.current = true;
    void Promise.resolve(exit(expired)).finally(() => {
      closing.current = false;
    });
  }
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  const [api] = useState(() =>
    account === "sample"
      ? sample()
      : client(account, () => {
          if (active.current) close(true);
        }),
  );
  return (
    <QueryClientProvider client={cache}>
      <Inbox
        api={api}
        demo={account === "sample"}
        leave={() => {
          if (account === "sample") exit();
          else
            Alert.alert(
              account.email,
              account.origin + "\nLocal reply text will be discarded.",
              [
                { text: "Cancel" },
                {
                  text: "Sign out",
                  style: "destructive",
                  onPress: () => close(),
                },
              ],
            );
        }}
      />
    </QueryClientProvider>
  );
}
function Welcome({
  enter,
  notice,
}: {
  enter: (value: Account) => void;
  notice: string;
}) {
  const [address, server] = useState(
    process.env.EXPO_PUBLIC_LETTERDESK_ORIGIN ?? "",
  );
  const [email, user] = useState("");
  const [password, secret] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState(notice);
  async function submit() {
    wait(true);
    try {
      enter(await login(address, email.trim(), password));
    } catch (e) {
      warn(e instanceof Error ? e.message : "Could not sign in.");
    } finally {
      wait(false);
    }
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[s.pad, { flexGrow: 1, justifyContent: "center" }]}
    >
      <Text style={s.tag}>TEAM INBOX</Text>
      <Text style={s.title}>Letterdesk</Text>
      <Text style={[s.meta, { marginBottom: 16 }]}>
        Sign in with your verified workspace account. Only enter a server you
        trust.
      </Text>
      {[
        {
          label: "Server URL",
          placeholder: "https://mail.example.com",
          value: address,
          change: server,
        },
        {
          label: "Email",
          placeholder: "you@example.com",
          value: email,
          change: user,
        },
        {
          label: "Password",
          placeholder: "Password",
          value: password,
          change: secret,
        },
      ].map(({ label, placeholder, value, change }, i) => (
        <View key={label} style={{ gap: 6 }}>
          <Text style={s.meta}>{label}</Text>
          <TextInput
            style={s.field}
            accessibilityLabel={label}
            placeholder={placeholder}
            placeholderTextColor={muted}
            autoCorrect={false}
            autoCapitalize="none"
            keyboardType={
              i === 0 ? "url" : i === 1 ? "email-address" : "default"
            }
            secureTextEntry={i === 2}
            value={value}
            onChangeText={change}
            editable={!busy}
          />
        </View>
      ))}
      {!!error && <Text style={s.body}>{error}</Text>}
      <Button
        primary
        label={busy ? "Signing in…" : "Sign in"}
        disabled={busy || !address || !email.trim() || !password}
        onPress={submit}
      />
      <Button
        label="Explore a sample inbox"
        disabled={busy}
        onPress={() => enter("sample")}
      />
    </ScrollView>
  );
}
