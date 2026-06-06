"use client";

import { create } from "zustand";
import type { Bbox } from "@/lib/geo";

type ViewportState = {
  bbox: Bbox | null;
  zoom: number;
  setViewport: (bbox: Bbox, zoom: number) => void;
};

export const useViewportStore = create<ViewportState>((set) => ({
  bbox: null, // null until the map reports its first bounds
  zoom: 15,
  setViewport: (bbox, zoom) => set({ bbox, zoom }),
}));
