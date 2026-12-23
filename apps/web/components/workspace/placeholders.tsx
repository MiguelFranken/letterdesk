function Rows({ count }: { count: number }) {
  return (
    <div aria-hidden className="divide-y motion-safe:animate-pulse">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-5">
          <div className="size-8 rounded-full bg-muted" />
          <div className="flex-1 space-y-2">
            <div className="h-3 w-1/3 rounded bg-muted" />
            <div
              className={
                i % 2
                  ? "h-3 w-2/3 rounded bg-muted"
                  : "h-3 w-5/6 rounded bg-muted"
              }
            />
          </div>
        </div>
      ))}
    </div>
  );
}

export function InboxPlaceholder() {
  return (
    <div role="status" className="flex h-dvh overflow-hidden">
      <span className="sr-only">Loading inbox</span>
      <div className="w-full border-r p-4 md:w-80">
        <div className="mb-4 h-9 rounded-lg bg-muted" />
        <Rows count={10} />
      </div>
      <div className="hidden flex-1 flex-col p-8 md:flex">
        <div className="h-6 w-1/2 rounded bg-muted" />
        <Rows count={2} />
        <div className="mt-auto h-40 rounded-xl border" />
      </div>
    </div>
  );
}

export function PanelPlaceholder() {
  return (
    <div role="status" className="min-w-0 flex-1 overflow-hidden">
      <span className="sr-only">Loading details</span>
      <div className="mx-auto max-w-3xl px-5 py-6 md:p-12">
        <div className="mb-3 h-7 w-40 rounded bg-muted" />
        <div className="mb-6 h-4 w-3/4 rounded bg-muted" />
        <Rows count={3} />
      </div>
    </div>
  );
}
