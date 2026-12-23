import { defineDynamic, defineTool } from "eve/tools";

import { uiInput, replyDescription } from "../lib/ui-catalog.js";

const render = defineTool({
  description: replyDescription,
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
