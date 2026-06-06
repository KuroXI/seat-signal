"use client";

import { CircleMarker, Tooltip } from "react-leaflet";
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
    <CircleMarker
      center={[spot.lat, spot.lon]}
      radius={9}
      pathOptions={{
        color: "#fffdf9",
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95,
      }}
      eventHandlers={{ click: () => onSelect(spot.id) }}
    >
      <Tooltip direction="top" offset={[0, -8]}>
        {spot.name}
      </Tooltip>
    </CircleMarker>
  );
}
