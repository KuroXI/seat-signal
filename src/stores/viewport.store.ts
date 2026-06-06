"use client";

import { create } from "zustand";
import type { Bbox } from "@/lib/geo";

type ViewportState = {
  bbox: Bbox | null;
  zoom: number;
  userCoords: { lat: number; lon: number } | null;
  setViewport: (bbox: Bbox, zoom: number) => void;
  setUserCoords: (coords: { lat: number; lon: number } | null) => void;
};

export const useViewportStore = create<ViewportState>((set) => ({
  bbox: null,
  zoom: 15,
  userCoords: null,
  setViewport: (bbox, zoom) => set({ bbox, zoom }),
  setUserCoords: (userCoords) => set({ userCoords }),
}));
