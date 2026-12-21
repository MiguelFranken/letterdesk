import { timingSafeEqual } from "node:crypto";
import { eveChannel } from "eve/channels/eve";
import type { AuthFn } from "eve/channels/auth";

const internal: AuthFn<Request> = async (request) => {
  const key = process.env.LETTERDESK_EVE_SECRET;
  if (!key || key.length < 32) return null;
  const supplied = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + key);
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  )
    return null;
  return {
    attributes: {
      scope: request.headers.get("x-letterdesk-scope") ?? "",
      zone: request.headers.get("x-letterdesk-zone") ?? "UTC",
    },
    authenticator: "letterdesk",
    principalId: "drafts",
    principalType: "service",
  };
};
export default eveChannel({ auth: internal });
