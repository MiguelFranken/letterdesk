import { os } from "@orpc/server";

import { inboxSnapshot } from "../inbox/snapshot";
import type { Actor } from "./access";

// This snapshot contains private notes and team suggestions. Mount only on session RPC.
export const inbox = os
  .$context<{ who: Actor }>()
  .handler(({ context: { who } }) => inboxSnapshot(who));

export const privateRouter = { inbox };
