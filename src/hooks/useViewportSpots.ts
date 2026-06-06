"use client";

import { keepPreviousData, skipToken } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { MIN_SPOT_ZOOM, POLL_MS } from "@/lib/constants";
import { snapBboxToTileGrid, tileKeysForBbox } from "@/lib/geo";
import { useViewportStore } from "@/stores/viewport.store";
import { trpc } from "@/trpc/client";

// Tiles we've already attempted to seed this session — never re-fire per tile.
const attemptedTiles = new Set<string>();

export function useViewportSpots() {
  const bbox = useViewportStore((s) => s.bbox);
  const zoom = useViewportStore((s) => s.zoom);
  // random startup stagger so concurrent clients don't poll in lockstep
  const [jitterMs] = useState(() => Math.floor(Math.random() * 5_000));

  const enabled = bbox !== null && zoom >= MIN_SPOT_ZOOM;
  // snapped bbox as query input: stable key across small pans, superset of viewport
  const snapped = bbox ? snapBboxToTileGrid(bbox) : null;
  const input = snapped ? { ...snapped, zoom } : null;

  const query = trpc.spots.getInViewport.useQuery(
    // Pass skipToken when not enabled so tRPC v11 skips the query without a type cast.
    enabled && input !== null ? input : skipToken,
    {
      refetchInterval: POLL_MS + jitterMs,
      refetchIntervalInBackground: false,
      placeholderData: keepPreviousData,
      staleTime: 30_000,
    },
  );

  const utils = trpc.useUtils();
  const seedMutation = trpc.spots.seedViewport.useMutation({
    onSuccess: (result) => {
      if (!result.cached) void utils.spots.getInViewport.invalidate();
    },
  });
  const seeding = seedMutation.isPending;
  const seedRef = useRef(seedMutation.mutate);
  seedRef.current = seedMutation.mutate;

  // Seed-on-empty: viewport at usable zoom returned no spots → try seeding once per tile.
  // The attemptedTiles Set is the real once-per-tile guard; adding `input` to deps is safe
  // because the set prevents re-firing even when `input` is recreated each render.
  // biome-ignore lint/correctness/useExhaustiveDependencies: input identity changes each render; JSON.stringify used as stable key
  useEffect(() => {
    if (!enabled || !input || !query.isSuccess || query.data.length > 0) return;
    const keys = tileKeysForBbox(input);
    if (keys.every((k) => attemptedTiles.has(k))) return;
    for (const k of keys) attemptedTiles.add(k);
    seedRef.current(input);
  }, [enabled, JSON.stringify(input), query.isSuccess, query.data]);

  return {
    spots: query.data ?? [],
    isLoading: query.isLoading && enabled,
    isError: query.isError,
    seeding,
    zoomedOut: bbox !== null && zoom < MIN_SPOT_ZOOM,
  };
}
