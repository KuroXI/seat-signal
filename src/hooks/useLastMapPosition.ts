"use client";

import { clientEnv } from "@/env.client";

const KEY = "seatsignal-map-pos";

export type MapPosition = { lat: number; lon: number; zoom: number };

const FALLBACK: MapPosition = {
  lat: clientEnv.NEXT_PUBLIC_DEFAULT_LAT,
  lon: clientEnv.NEXT_PUBLIC_DEFAULT_LON,
  zoom: 15,
};

/** Initial map center: last viewed position, else the configured city (Manila). */
export function loadMapPosition(): MapPosition {
  if (typeof window === "undefined") return FALLBACK;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return FALLBACK;
    const parsed = JSON.parse(raw) as Partial<MapPosition>;
    if (
      typeof parsed.lat === "number" &&
      typeof parsed.lon === "number" &&
      typeof parsed.zoom === "number"
    ) {
      return parsed as MapPosition;
    }
  } catch {
    // corrupted storage — fall through to default
  }
  return FALLBACK;
}

export function saveMapPosition(pos: MapPosition): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(pos));
  } catch {
    // storage full/blocked — non-fatal
  }
}
