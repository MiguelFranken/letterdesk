import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";

// One component per answer. Letterdesk owns layout, recipient and actions.
export const uiCatalog = defineCatalog(schema, {
  components: {
    Reply: {
      description: "An editable customer reply for operator review.",
      props: z.strictObject({ text: z.string().trim().min(1).max(30_000) }),
    },
  },
  actions: {},
});

export const uiInput = z.strictObject({
  type: z.literal("Reply"),
  props: uiCatalog.data.components.Reply.props,
});

export const replyDescription =
  "Show one complete customer reply for review. Put only its plain text body in props.text. This never sends mail. Finish all lookups first.";
