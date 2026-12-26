const day = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const time = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

export function Timestamp({
  value,
  extended = false,
}: {
  value: string;
  extended?: boolean;
}) {
  const date = new Date(value);

  return (
    <time
      dateTime={value}
      title={date.toUTCString()}
      className="shrink-0 text-meta font-normal text-muted-foreground tabular-nums"
    >
      {day.format(date)}
      {extended && <span> · {time.format(date)} UTC</span>}
    </time>
  );
}
