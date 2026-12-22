import { fetch as nativeFetch } from "expo/fetch";
import * as store from "expo-secure-store";

import { client as rpc, readCookie, type Session } from "./transport";
export type { Session } from "./transport";
const key = "letterdesk.session.v1";
const options = { credentials: "omit", redirect: "error" } as const;

export async function restore(): Promise<Session | null> {
  const value = await store.getItemAsync(key);
  return value ? JSON.parse(value) : null;
}
export async function login(address: string, email: string, password: string) {
  const url = new URL(address.trim());
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw Error("Enter your Letterdesk HTTPS origin without a path.");
  const origin = url.origin;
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
        : "Check your address, password, verified email and server URL.",
    );
  const cookie = readCookie(response.headers);
  if (!cookie) throw Error("Missing session. Check the Letterdesk server URL.");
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
