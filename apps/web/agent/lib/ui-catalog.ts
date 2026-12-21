import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/react/schema";
import { z } from "zod";

// One component per answer. Letterdesk owns layout, recipient and actions.
export const uiCatalog = defineCatalog(schema, {
  components: {
    Reply: {
      description: "An editable customer reply for operator review.",
      props: z.strictObject({ text: z.string().trim().min(1).max(30000) }),
    },
  },
  actions: {},
});

export const uiInput = z.strictObject({
  type: z.literal("Reply"),
  props: uiCatalog.data.components.Reply.props,
});
