import { defineRegistry, JSONUIProvider, Renderer } from "@json-render/react";
import { createContext, useContext } from "react";
import type { ComponentProps } from "react";

import { uiCatalog } from "@/agent/lib/ui-catalog";

import { AgentReply } from "./reply";

type ReplyProps = ComponentProps<typeof AgentReply>;
const Controls = createContext<Omit<ReplyProps, "text"> | null>(null);
const { registry } = defineRegistry(uiCatalog, {
  components: {
    Reply: ({ props }) => {
      const controls = useContext(Controls);

      return controls && <AgentReply {...controls} text={props.text} />;
    },
  },
});

// Never pass callbacks or delivery metadata through model-generated props.
export function GeneratedUi({ text, ...controls }: ReplyProps) {
  const spec = {
    root: "answer",
    elements: { answer: { type: "Reply", props: { text }, children: [] } },
  };

  return (
    <Controls.Provider value={controls}>
      <JSONUIProvider registry={registry}>
        <Renderer registry={registry} spec={spec} />
      </JSONUIProvider>
    </Controls.Provider>
  );
}
