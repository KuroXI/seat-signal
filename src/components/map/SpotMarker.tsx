"use client";

import { Marker } from "@vis.gl/react-maplibre";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";

const SEAT_COLORS: Record<string, string> = {
  empty: "#7a9a65", // sage — seats available
  half: "#c9a24b", // amber
  full: "#b5543d", // terracotta
};
const NO_DATA = "#b8a68e";

export function SpotMarker({
  spot,
  onSelect,
}: {
  spot: SpotWithStatusDTO;
  onSelect: (id: string) => void;
}) {
  const color = spot.status
    ? (SEAT_COLORS[spot.status.seats] ?? NO_DATA)
    : NO_DATA;
  return (
    <Marker
      longitude={spot.lon}
      latitude={spot.lat}
      onClick={(e) => {
        // Stop the click bubbling to the map (would deselect / pan).
        e.originalEvent.stopPropagation();
        onSelect(spot.id);
      }}
    >
      <div
        data-testid="spot-marker"
        title={spot.name}
        className="h-[18px] w-[18px] cursor-pointer rounded-full border-2 border-white shadow-md"
        style={{ backgroundColor: color }}
      />
    </Marker>
  );
}
