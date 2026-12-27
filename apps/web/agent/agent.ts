import { defineAgent } from "eve";
import { defineDynamic } from "eve/models";

import { modelFor } from "../lib/agent/models";

export default defineAgent({
  model: defineDynamic(() => ({
    model: modelFor("generation"),
    modelOptions: {
      providerOptions: {
        gateway: { transcripts: false },
        openai: { store: false },
      },
    },
  })),
  experimental: { workflow: { retention: 0 } },
  defaultTools: false,
  limits: { sessionTimeoutMs: 360_000 },
});
