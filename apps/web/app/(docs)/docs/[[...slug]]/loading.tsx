export default function LoadingArticle() {
  return (
    <div
      role="status"
      className="mx-auto w-full max-w-3xl space-y-4 p-8 motion-safe:animate-pulse"
    >
      <span className="sr-only">Loading documentation</span>
      <div className="mb-8 h-9 w-1/2 rounded bg-muted" />
      <div className="h-4 rounded bg-muted" />
      <div className="h-4 w-5/6 rounded bg-muted" />
      <div className="h-40 rounded-xl bg-muted" />
    </div>
  );
}
