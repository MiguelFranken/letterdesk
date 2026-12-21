import { defineDynamic, defineTool } from "eve/tools";
import { uiInput } from "../lib/ui-catalog.js";

const render = defineTool({
  description:
    "Show one complete customer reply for review. Put only its plain text body in props.text. This never sends mail. Finish all lookups first.",
  inputSchema: uiInput,
  endsTurn: true,
  execute: () => ({ rendered: true }),
});

export default defineDynamic((ctx) => {
  const scope = ctx.session.auth.current?.attributes.scope;
  return typeof scope === "string" && !JSON.parse(scope).run
    ? { render_ui: render }
    : null;
});
