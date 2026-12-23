import { defineDynamic, defineInstructions } from "eve/instructions";

import { context } from "../lib/context.js";

export default defineDynamic(async (ctx) => {
  const data = await ctx.memo(["thread", ctx.session.id], () =>
    context(ctx.session.auth.current?.attributes.scope),
  );

  return defineInstructions({
    role: "user",
    content:
      "Authorized thread snapshot and team guidance (JSON): " +
      JSON.stringify(data),
  });
});
