import { defineDynamic, defineInstructions } from "eve/instructions";

export function localTime(now: Date, zone: unknown) {
  const timeZone = typeof zone === "string" ? zone : "UTC";
  try {
    return (
      new Intl.DateTimeFormat("en-GB", {
        dateStyle: "full",
        timeStyle: "short",
        timeZone,
      }).format(now) +
      " (" +
      timeZone +
      ")"
    );
  } catch {
    return now.toISOString();
  }
}

export default defineDynamic((ctx) =>
  defineInstructions({
    content:
      "Operator's current local time: " +
      localTime(ctx.now, ctx.session.auth.current?.attributes.zone) +
      ". Resolve relative dates using this calendar and the message timestamps.",
  }),
);
