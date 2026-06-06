"use client";

import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer } from "react-leaflet";
import { loadMapPosition } from "@/hooks/useLastMapPosition";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { RecenterButton } from "./RecenterButton";
import { SpotMarker } from "./SpotMarker";
import { ViewportTracker } from "./ViewportTracker";

export default function MapView({
  spots,
  onSelectSpot,
  onGeolocationDenied,
}: {
  spots: SpotWithStatusDTO[];
  onSelectSpot: (id: string) => void;
  onGeolocationDenied: () => void;
}) {
  const initial = loadMapPosition();
  return (
    <MapContainer
      center={[initial.lat, initial.lon]}
      zoom={initial.zoom}
      className="h-full w-full"
      zoomControl={false}
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ViewportTracker />
      {spots.map((s) => (
        <SpotMarker key={s.id} spot={s} onSelect={onSelectSpot} />
      ))}
      <RecenterButton onDenied={onGeolocationDenied} />
    </MapContainer>
  );
}
