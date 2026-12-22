export const local =
  __DEV__ && process.env.EXPO_PUBLIC_LETTERDESK_LOCAL === "1";
export const origin = local
  ? "http://letterdesk.local:1356"
  : "https://letterdesk-eight.vercel.app";
