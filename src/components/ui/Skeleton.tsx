import { cn } from "@/lib/utils";

// shadcn Skeleton primitive. bg-muted maps to cafe-chip via the theme vars.
function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-muted", className)}
      {...props}
    />
  );
}

function SpotListSkeleton() {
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

export { Skeleton, SpotListSkeleton };
