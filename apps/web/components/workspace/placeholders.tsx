import { Skeleton } from "@letterdesk/ui/components/skeleton";

function Rows({ count }: { count: number }) {
  return (
    <div aria-hidden className="divide-y">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-5">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className={i % 2 ? "h-3 w-2/3" : "h-3 w-5/6"} />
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
      <div className="w-full border-r p-4 md:w-mailbox">
        <Skeleton className="mb-4 h-9 rounded-lg" />
        <Rows count={10} />
      </div>
      <div className="hidden flex-1 flex-col p-8 md:flex">
        <Skeleton className="h-6 w-1/2 rounded" />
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
      <div className="mx-auto max-w-reading px-5 py-6 md:p-12">
        <Skeleton className="mb-3 h-7 w-40 rounded" />
        <Skeleton className="mb-6 h-4 w-3/4 rounded" />
        <Rows count={3} />
      </div>
    </div>
  );
}
