export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div className={`animate-pulse rounded-lg bg-cafe-chip ${className}`} />
  );
}

export function SpotListSkeleton() {
  return (
    <div className="space-y-3 p-4" data-testid="list-skeleton">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="space-y-2 rounded-xl bg-cafe-surface p-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
