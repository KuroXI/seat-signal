"use client";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { SpotListSkeleton } from "@/components/ui/Skeleton";
import { sortByDistance } from "@/lib/geo";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { SpotListItem } from "./SpotListItem";

export function SpotList({
  spots,
  isLoading,
  isError,
  seeding,
  zoomedOut,
  origin,
  onSelect,
}: {
  spots: SpotWithStatusDTO[];
  isLoading: boolean;
  isError: boolean;
  seeding: boolean;
  zoomedOut: boolean;
  origin: { lat: number; lon: number } | null;
  onSelect: (id: string) => void;
}) {
  if (zoomedOut) {
    return (
      <EmptyState
        title="Zoom in to see spots"
        hint="Spots load at street level"
      />
    );
  }
  if (isLoading) return <SpotListSkeleton />;

  const sorted = origin ? sortByDistance(spots, origin) : spots;
  return (
    <div className="space-y-2 p-4 pt-2">
      {isError ? (
        <ErrorBanner message="Couldn't refresh — showing last known data" />
      ) : null}
      {seeding ? (
        <p
          className="px-1 text-cafe-muted text-sm"
          data-testid="seeding-notice"
        >
          Finding spots near you…
        </p>
      ) : null}
      {sorted.length === 0 && !seeding ? (
        <EmptyState
          title="No spots here yet"
          hint="Adding your own spot arrives in the next update"
        />
      ) : (
        sorted.map((s) => (
          <SpotListItem
            key={s.id}
            spot={s}
            origin={origin}
            onSelect={onSelect}
          />
        ))
      )}
    </div>
  );
}
