const dateLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

export function MessageTime({
  value,
  showDate,
}: {
  value: string;
  showDate: boolean;
}) {
  const date = new Date(value);

  return (
    <time
      dateTime={value}
      title={date.toUTCString()}
      className="shrink-0 font-normal tabular-nums"
    >
      <span className={showDate ? undefined : "sr-only"}>
        {dateLabel.format(date)} ·{" "}
      </span>
      {clock.format(date)}
      <span className="sr-only"> UTC</span>
    </time>
  );
}
