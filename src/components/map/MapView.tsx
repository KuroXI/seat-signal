"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { AttributionControl, Map as MapGL } from "@vis.gl/react-maplibre";
import { loadMapPosition } from "@/hooks/useLastMapPosition";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { RecenterButton } from "./RecenterButton";
import { SpotMarker } from "./SpotMarker";
import { useViewportPublisher } from "./ViewportTracker";

// OpenFreeMap "positron" — light neutral vector basemap; no token, no usage
// caps. Fits the cream Warm Café palette and makes status markers pop.
const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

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
  const { onLoad, onMoveEnd, onZoomEnd } = useViewportPublisher();

  return (
    <MapGL
      initialViewState={{
        longitude: initial.lon,
        latitude: initial.lat,
        zoom: initial.zoom,
      }}
      mapStyle={MAP_STYLE}
      style={{ width: "100%", height: "100%" }}
      attributionControl={false}
      onLoad={onLoad}
      onMoveEnd={onMoveEnd}
      onZoomEnd={onZoomEnd}
    >
      {/* OSM attribution is required (OpenFreeMap tiles derive from OSM). The
          source TileJSON carries it at runtime; customAttribution guarantees
          it is present immediately, independent of async TileJSON load. */}
      <AttributionControl
        position="bottom-right"
        compact={false}
        customAttribution='© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors'
      />
      {spots.map((s) => (
        <SpotMarker key={s.id} spot={s} onSelect={onSelectSpot} />
      ))}
      <RecenterButton onDenied={onGeolocationDenied} />
    </MapGL>
  );
}
