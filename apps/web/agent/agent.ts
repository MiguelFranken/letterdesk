import { defineDynamic } from "eve/models";
import { modelFor } from "../lib/agent/models";
import { defineAgent } from "eve";
export default defineAgent({
  model: defineDynamic(() => modelFor("generation")),
  defaultTools: false,
  limits: { sessionTimeoutMs: 360000 },
});
