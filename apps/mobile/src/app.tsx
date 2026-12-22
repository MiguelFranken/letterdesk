import { GestureHandlerRootView } from "react-native-gesture-handler";
import { local, origin } from "./origin";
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
  const current = useRef(account);
  useEffect(() => {
    current.current = account;
  }, [account]);
  async function exit(expired = false) {
    if (current.current !== account) return;
    current.current = undefined;
    if (account && account !== "sample") {
      try {
        await forget();
      } catch {
        current.current = account;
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
    <GestureHandlerRootView style={{ flex: 1 }}>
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
    </GestureHandlerRootView>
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
  const [api] = useState(() =>
    account === "sample"
      ? sample()
      : client(account, () => {
          void exit(true);
        }),
  );
  return (
    <QueryClientProvider client={cache}>
      <Inbox
        api={api}
        account={account}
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
                  onPress: () => exit(),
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
  const [email, user] = useState(__DEV__ && local ? "iphone@example.org" : "");
  const [password, secret] = useState(
    __DEV__ && local ? "local-inbox-only" : "",
  );
  const [busy, wait] = useState(false);
  const [error, warn] = useState(notice);
  async function submit() {
    wait(true);
    try {
      enter(await login(email.trim(), password));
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
      <Text style={s.title}>Letterdesk</Text>
      <Text style={[s.meta, { marginBottom: 16 }]}>
        {local
          ? "Local test inbox · " + origin
          : "Sign in with your verified workspace account."}
      </Text>
      {!local &&
        [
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
              keyboardType={i === 0 ? "email-address" : "default"}
              secureTextEntry={i === 1}
              value={value}
              onChangeText={change}
              editable={!busy}
            />
          </View>
        ))}
      {!!error && <Text style={s.body}>{error}</Text>}
      <Button
        primary
        label={busy ? "Signing in…" : local ? "Open local inbox" : "Sign in"}
        disabled={busy || !email.trim() || !password}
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
