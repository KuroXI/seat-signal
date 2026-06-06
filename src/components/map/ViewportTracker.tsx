"use client";

import type { MapEvent, ViewStateChangeEvent } from "@vis.gl/react-maplibre";
import type { Map as MapLibreMap } from "maplibre-gl";
import { useCallback, useEffect, useRef } from "react";
import { saveMapPosition } from "@/hooks/useLastMapPosition";
import { useViewportStore } from "@/stores/viewport.store";

const DEBOUNCE_MS = 400;

/**
 * Wires MapLibre move/zoom/load events to the viewport store + last-position
 * persistence. Returns handlers to spread onto the <Map> component. Replaces
 * the former react-leaflet <ViewportTracker> child — GL exposes map events as
 * props on <Map> rather than via child-component hooks.
 */
export function useViewportPublisher() {
  const setViewport = useViewportStore((s) => s.setViewport);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const publish = useCallback(
    (map: MapLibreMap) => {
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
    },
    [setViewport],
  );

  const debouncedPublish = useCallback(
    (map: MapLibreMap) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => publish(map), DEBOUNCE_MS);
    },
    [publish],
  );

  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  // onLoad fires once the map is ready → publish initial bounds immediately.
  const onLoad = useCallback((e: MapEvent) => publish(e.target), [publish]);
  const onMoveEnd = useCallback(
    (e: ViewStateChangeEvent) => debouncedPublish(e.target),
    [debouncedPublish],
  );
  const onZoomEnd = useCallback(
    (e: ViewStateChangeEvent) => debouncedPublish(e.target),
    [debouncedPublish],
  );

  return { onLoad, onMoveEnd, onZoomEnd };
}
