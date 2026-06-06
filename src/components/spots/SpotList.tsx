"use client";

import { Button } from "@/components/ui/button";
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
  onAddSpot,
}: {
  spots: SpotWithStatusDTO[];
  isLoading: boolean;
  isError: boolean;
  seeding: boolean;
  zoomedOut: boolean;
  origin: { lat: number; lon: number } | null;
  onSelect: (id: string) => void;
  onAddSpot?: () => void;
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
        <div>
          <EmptyState
            title="No spots here yet"
            hint="Know a good study spot?"
          />
          {onAddSpot ? (
            <Button
              type="button"
              data-testid="add-spot-cta"
              onClick={onAddSpot}
              className="mx-auto block h-auto rounded-full px-5 py-2 font-semibold"
            >
              + Add this spot
            </Button>
          ) : null}
        </div>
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
