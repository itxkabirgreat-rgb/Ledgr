export default function ShopLoading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-8 w-44 animate-pulse rounded-xl bg-border/60" />
      <div className="grid grid-cols-2 gap-3">
        <div className="h-28 animate-pulse rounded-2xl bg-surface border border-border" />
        <div className="h-28 animate-pulse rounded-2xl bg-surface border border-border" />
      </div>
      <div className="h-32 animate-pulse rounded-2xl bg-surface border border-border" />
      <div className="h-48 animate-pulse rounded-2xl bg-surface border border-border" />
    </div>
  );
}
