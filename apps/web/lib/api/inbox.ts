import { os } from "@orpc/server";

import { listInput, historyInput, conversationPage } from "../inbox/pages";
import { inboxSnapshot } from "../inbox/snapshot";
import type { Actor } from "./access";

// This snapshot contains private notes and team suggestions. Mount only on session RPC.
export const inbox = os
  .$context<{ who: Actor }>()
  .input(listInput.optional())
  .handler(({ context: { who }, input }) => inboxSnapshot(who, input));

const conversation = os
  .$context<{ who: Actor }>()
  .input(historyInput)
  .handler(({ context: { who }, input }) =>
    conversationPage(who.tenant, input),
  );

export const privateRouter = { inbox, conversation };
