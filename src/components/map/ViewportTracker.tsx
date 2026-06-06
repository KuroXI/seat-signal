"use client";

import { useEffect, useRef } from "react";
import { useMap, useMapEvents } from "react-leaflet";
import { saveMapPosition } from "@/hooks/useLastMapPosition";
import { useViewportStore } from "@/stores/viewport.store";

const DEBOUNCE_MS = 400;

export function ViewportTracker() {
  const setViewport = useViewportStore((s) => s.setViewport);
  const map = useMap();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const publish = () => {
    const b = map.getBounds();
    const zoom = map.getZoom();
    setViewport(
      {
        south: b.getSouth(),
        west: b.getWest(),
        north: b.getNorth(),
        east: b.getEast(),
      },
      zoom,
    );
    const c = map.getCenter();
    saveMapPosition({ lat: c.lat, lon: c.lng, zoom });
  };

  useMapEvents({
    moveend: () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(publish, DEBOUNCE_MS);
    },
    zoomend: () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(publish, DEBOUNCE_MS);
    },
  });

  // publish initial bounds once the map exists
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on mount
  useEffect(() => {
    publish();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return null;
}
