import { defineAgent } from "eve";
import { defineDynamic } from "eve/models";

import { modelFor } from "../lib/agent/models";

export default defineAgent({
  model: defineDynamic(() => modelFor("generation")),
  defaultTools: false,
  limits: { sessionTimeoutMs: 360_000 },
});
