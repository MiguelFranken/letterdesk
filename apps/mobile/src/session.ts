import { fetch as nativeFetch } from "expo/fetch";
import * as store from "expo-secure-store";

import { client as rpc, readCookie, type Session } from "./transport";
export type { Session } from "./transport";
import { local, origin } from "./origin";
const key = local ? "letterdesk.local.session.v1" : "letterdesk.session.v1";
const options = { credentials: "omit", redirect: "error" } as const;

export async function restore(): Promise<Session | null> {
  const value = await store.getItemAsync(key);
  const session: Session | null = value ? JSON.parse(value) : null;
  return session?.origin === origin ? session : null;
}
export async function login(email: string, password: string) {
  const response = await nativeFetch(origin + "/api/auth/sign-in/email", {
    ...options,
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok)
    throw Error(
      response.status === 429
        ? "Too many attempts. Try again later."
        : "Check your email and password and confirm your email address.",
    );
  const cookie = readCookie(response.headers);
  if (!cookie)
    throw Error("Letterdesk did not return a session. Please try again.");
  const session = { origin, cookie, email };
  await store.setItemAsync(key, JSON.stringify(session), {
    keychainAccessible: store.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  return session;
}
export async function forget() {
  await store.deleteItemAsync(key);
}
export async function logout({ origin, cookie }: Session) {
  const result = await nativeFetch(origin + "/api/auth/sign-out", {
    ...options,
    method: "POST",
    headers: { origin, cookie, "content-type": "application/json" },
    body: "{}",
  });
  if (!result.ok) throw Error("Sign-out failed");
}
export function client(session: Session, expired: () => void) {
  return rpc(session, expired, (url, init) =>
    nativeFetch(String(url), { ...init, ...options }),
  );
}
