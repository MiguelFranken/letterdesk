import { createLetterdeskClient } from "@letterdesk/api-client";
export type Session = { origin: string; cookie: string; email: string };
export function readCookie(headers: Headers) {
  return headers
    .get("set-cookie")
    ?.match(
      /(?:^|,\s*)((?:__Secure-)?letterdesk\.session_token=[^;,\s]+)/i,
    )?.[1];
}
export function client(
  { origin, cookie }: Session,
  expired: () => void,
  request: typeof fetch,
) {
  return createLetterdeskClient({
    origin,
    headers: async () => ({ origin, cookie }),
    fetch: async (input, init) => {
      const response = await request(input, init);
      if (response.status === 401) expired();
      return response;
    },
  });
}
