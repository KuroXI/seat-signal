"use client";

import { haversineMeters } from "@/lib/geo";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { FreshnessDot } from "./FreshnessDot";
import { StatusPill } from "./StatusPill";

function distanceLabel(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

export function SpotListItem({
  spot,
  origin,
  onSelect,
}: {
  spot: SpotWithStatusDTO;
  origin: { lat: number; lon: number } | null;
  onSelect: (id: string) => void;
}) {
  const distance = origin
    ? distanceLabel(haversineMeters(origin.lat, origin.lon, spot.lat, spot.lon))
    : null;
  return (
    <button
      type="button"
      data-testid="spot-list-item"
      onClick={() => onSelect(spot.id)}
      className="w-full rounded-xl bg-cafe-bg p-3 text-left transition-colors hover:bg-cafe-chip"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-semibold text-cafe-ink text-sm">
          {spot.name}
        </span>
        {distance ? (
          <span className="shrink-0 text-cafe-muted text-xs">{distance}</span>
        ) : null}
      </div>
      <div className="mt-1.5">
        <StatusPill status={spot.status} />
      </div>
      {spot.status ? (
        <div className="mt-1.5">
          <FreshnessDot
            lastReportAt={spot.status.lastReportAt}
            reportCount={spot.status.reportCount}
          />
        </div>
      ) : null}
    </button>
  );
}
