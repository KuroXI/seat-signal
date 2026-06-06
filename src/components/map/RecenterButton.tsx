"use client";

import { useMap } from "@vis.gl/react-maplibre";
import { useState } from "react";
import { useViewportStore } from "@/stores/viewport.store";

export function RecenterButton({ onDenied }: { onDenied: () => void }) {
  const { current: map } = useMap();
  const setUserCoords = useViewportStore((s) => s.setUserCoords);
  const [locating, setLocating] = useState(false);

  const locate = () => {
    if (!navigator.geolocation) {
      onDenied();
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        setUserCoords(coords);
        map?.flyTo({
          center: [coords.lon, coords.lat],
          zoom: Math.max(map.getZoom(), 15),
        });
      },
      () => {
        setLocating(false);
        onDenied();
      },
      { timeout: 10_000 },
    );
  };

  return (
    <button
      type="button"
      data-testid="recenter-button"
      aria-label="Center on my location"
      onClick={locate}
      className="absolute right-3 bottom-[46vh] z-[1000] flex h-11 w-11 items-center justify-center rounded-full border border-cafe-border bg-cafe-surface shadow-md lg:right-[384px] lg:bottom-6"
    >
      {locating ? "…" : "◎"}
    </button>
  );
}
