import { contract } from "@letterdesk/api-contract";
import { implement, ORPCError, createRouterClient } from "@orpc/server";
import { authorize, type Actor } from "./access";
import { listThreads, history } from "./reads";
import { settle, suggest, send } from "./commands";
const api = implement(contract).$context<{ who: Actor }>();
export const router = api.router({
  threads: {
    list: api.threads.list.handler(async ({ context: { who }, input }) => {
      await authorize(who, "threads:read", "threads.list");
      const page = await listThreads(
        who.tenant,
        input,
        undefined,
        who.actor.startsWith("web:"),
      );
      return {
        ...page,
        items: page.items.map(
          ({
            starter,
            id,
            subject,
            lastActivityAt,
            latestStatus,
            state,
            needsReply,
          }) => ({
            ...(starter ? { starter } : {}),
            id,
            subject,
            lastActivityAt,
            latestStatus,
            state,
            needsReply,
          }),
        ),
      };
    }),
    get: api.threads.get.handler(async ({ context: { who }, input }) => {
      await authorize(who, "threads:read", "threads.get");
      const [item] = (
        await listThreads(who.tenant, { limit: 1 }, input.threadId)
      ).items;
      if (!item) throw new ORPCError("NOT_FOUND");
      return item;
    }),
    setSettled: api.threads.setSettled.handler(
      async ({ context: { who }, input }) => {
        await authorize(who, "threads:write", "threads.setSettled");
        if (
          !(await settle(
            who.tenant,
            input.threadId,
            input.settled,
            input.receivedDigest,
          ))
        )
          throw new ORPCError("CONFLICT");
        return { settled: input.settled };
      },
    ),
  },
  messages: {
    list: api.messages.list.handler(async ({ context: { who }, input }) => {
      await authorize(who, "messages:read", "messages.list");
      return history(who.tenant, input);
    }),
    reply: api.messages.reply.handler(async ({ context: { who }, input }) => {
      await authorize(who, "messages:send", "messages.reply");
      return send(who, input);
    }),
  },
  drafts: {
    create: api.drafts.create.handler(async ({ context: { who }, input }) => {
      await authorize(who, "drafts:write", "drafts.create");
      return suggest(who, input);
    }),
  },
});
export function direct(who: Actor) {
  return createRouterClient(router, { context: { who } });
}
