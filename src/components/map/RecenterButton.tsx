"use client";

import { useMap } from "@vis.gl/react-maplibre";
import { useState } from "react";
import { Button } from "@/components/ui/button";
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
    <Button
      type="button"
      variant="outline"
      size="icon"
      data-testid="recenter-button"
      aria-label="Center on my location"
      onClick={locate}
      className="absolute right-3 bottom-[46vh] z-[1000] h-11 w-11 rounded-full border-cafe-border bg-cafe-surface text-cafe-ink shadow-md hover:bg-cafe-chip lg:right-[384px] lg:bottom-6"
    >
      {locating ? "…" : "◎"}
    </Button>
  );
}
