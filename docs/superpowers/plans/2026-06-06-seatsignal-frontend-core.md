# SeatSignal Frontend Core Implementation Plan (Plan 3 of 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The visible app: Warm Café-themed Leaflet map + spot list with 60s polling, seed-on-empty, and the responsive split/floating layout — replacing the default Next.js page, backed by the live Plan 2 API.

**Architecture:** Client components subscribe to one Zustand viewport store; map and list share a single `spots.getInViewport` query (snapped-bbox key, 60s polling). Empty viewport at zoom≥13 fires `seedViewport` once per tile key then invalidates. Mobile: full-bleed map with a draggable bottom sheet for the list. Desktop (≥1024px): full-bleed map + floating list panel top-right (user-validated design). Markers are colored `CircleMarker`s — no icon assets, no `leaflet-defaulticon-compatibility` needed (sanctioned deviation from the spec's dependency list; visual contract unchanged).

**Tech Stack:** react-leaflet v5 (React 19), leaflet, zustand, Tailwind v4 (`@theme` tokens), TanStack Query via existing `trpc` client, Playwright.

**Spec:** `docs/superpowers/specs/2026-06-06-seatsignal-design.md` (UI section). Plan 2 complete: `trpc.spots.getInViewport/getById/seedViewport` live; Neon already holds ~150 seeded Manila spots, so local E2E sees real data.

**Existing pieces to reuse:** `trpc` + `TRPCProvider` (`@/trpc/client`), `clientEnv` (`@/env.client` — Manila defaults), `Bbox`/`haversineMeters`/`snapBboxToTileGrid`/`tileKeysForBbox` (`@/lib/geo`), constants (`POLL_MS=60000`, `MIN_SPOT_ZOOM=13`), `SpotWithStatusDTO` shape `{id,name,amenity,source,lat,lon,address,status:{seats,noise,outlets,reportCount,lastReportAt,confidence}|null}` (import its type from `@/server/domain/spot.dto` — type-only).

**Warm Café palette (user-validated via mockups):**
bg `#faf6f0`, surface `#fffdf9`, border `#e8ddcc`, ink `#3d2c1e`, muted `#a08c72`, faint `#b8a68e`, primary `#8c5a3a`, sage `#7a9a65` (seats empty), amber `#c9a24b` (half), terracotta `#b5543d` (full), chipbg `#f0e9dc`.

**Conventions:** `bun run lint && bun run test && bunx tsc --noEmit` before every commit. All map code is client-only; never import `@/server/*` values in client files (DTO **type** import is fine).

---

### Task 1: Theme tokens, deps, pure display libs (TDD)

**Files:**
- Modify: `src/app/globals.css` (Warm Café `@theme` tokens)
- Modify: `src/lib/constants.ts` (add `FRESHNESS_GREY_MIN`)
- Modify: `src/lib/geo.ts` (add `sortByDistance`)
- Create: `src/lib/freshness.ts`
- Test: `tests/unit/lib/freshness.test.ts`, append to `tests/unit/lib/geo.test.ts`

- [ ] **Step 1: Install deps**

```bash
bun add leaflet react-leaflet zustand
bun add -d @types/leaflet
```

- [ ] **Step 2: Theme tokens** — in `src/app/globals.css`, inside the existing `@theme inline` block (or a new `@theme` block right after the tailwind import if none exists), add:

```css
  --color-cafe-bg: #faf6f0;
  --color-cafe-surface: #fffdf9;
  --color-cafe-border: #e8ddcc;
  --color-cafe-ink: #3d2c1e;
  --color-cafe-muted: #a08c72;
  --color-cafe-faint: #b8a68e;
  --color-cafe-primary: #8c5a3a;
  --color-cafe-sage: #7a9a65;
  --color-cafe-amber: #c9a24b;
  --color-cafe-terracotta: #b5543d;
  --color-cafe-chip: #f0e9dc;
```

Also set the page background: change the `body` rule (or add one) to `background: var(--color-cafe-bg); color: var(--color-cafe-ink);`. Keep existing font setup.

- [ ] **Step 3: Constant** — append to `src/lib/constants.ts`:

```ts
export const FRESHNESS_GREY_MIN = 60; // status pill greys out past this
```

- [ ] **Step 4: Failing tests for freshness** — `tests/unit/lib/freshness.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { freshnessLabel, isStaleDisplay } from "@/lib/freshness";

const NOW = new Date("2026-06-06T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000);

describe("freshnessLabel", () => {
  it("under a minute → 'just now'", () => {
    expect(freshnessLabel(ago(0.5), NOW)).toBe("just now");
  });
  it("minutes", () => {
    expect(freshnessLabel(ago(4), NOW)).toBe("4 min ago");
  });
  it("hours past 60 min", () => {
    expect(freshnessLabel(ago(61), NOW)).toBe("1 hr ago");
    expect(freshnessLabel(ago(150), NOW)).toBe("2 hr ago");
  });
});

describe("isStaleDisplay", () => {
  it("fresh under 60 min", () => {
    expect(isStaleDisplay(ago(59), NOW)).toBe(false);
  });
  it("stale at/after 60 min", () => {
    expect(isStaleDisplay(ago(60), NOW)).toBe(true);
  });
});
```

And append to `tests/unit/lib/geo.test.ts` (new describe at the end; extend the import to include `sortByDistance`):

```ts
describe("sortByDistance", () => {
  it("sorts nearest-first without mutating input", () => {
    const items = [
      { id: "far", lat: 14.7, lon: 121.1 },
      { id: "near", lat: 14.601, lon: 120.985 },
    ];
    const sorted = sortByDistance(items, { lat: 14.6, lon: 120.984 });
    expect(sorted.map((i) => i.id)).toEqual(["near", "far"]);
    expect(items.map((i) => i.id)).toEqual(["far", "near"]);
  });
});
```

- [ ] **Step 5: Run to verify failure** — `bun run test` → FAIL (freshness module missing, sortByDistance not exported).

- [ ] **Step 6: Implement** — `src/lib/freshness.ts`:

```ts
import { FRESHNESS_GREY_MIN } from "@/lib/constants";

export function freshnessLabel(lastReportAt: Date, now: Date): string {
  const min = Math.floor((now.getTime() - lastReportAt.getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  return `${Math.floor(min / 60)} hr ago`;
}

export function isStaleDisplay(lastReportAt: Date, now: Date): boolean {
  const min = (now.getTime() - lastReportAt.getTime()) / 60_000;
  return min >= FRESHNESS_GREY_MIN;
}
```

Append to `src/lib/geo.ts`:

```ts
export function sortByDistance<T extends { lat: number; lon: number }>(
  items: readonly T[],
  origin: { lat: number; lon: number },
): T[] {
  return [...items].sort(
    (a, b) =>
      haversineMeters(origin.lat, origin.lon, a.lat, a.lon) -
      haversineMeters(origin.lat, origin.lon, b.lat, b.lon),
  );
}
```

- [ ] **Step 7: Verify** — `bun run test` → 53 unit tests green (47 + 5 freshness + 1 sort). Lint + tsc clean.

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "feat: add Warm Café theme tokens and display libs (TDD)"
```

---

### Task 2: Viewport store + data hooks

**Files:**
- Create: `src/stores/viewport.store.ts`, `src/hooks/useLastMapPosition.ts`, `src/hooks/useViewportSpots.ts`

- [ ] **Step 1: Store** — `src/stores/viewport.store.ts`:

```ts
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
```

- [ ] **Step 2: Last-position persistence** — `src/hooks/useLastMapPosition.ts`:

```ts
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
```

- [ ] **Step 3: Spots query + seed-on-empty** — `src/hooks/useViewportSpots.ts`:

```ts
"use client";

import { keepPreviousData } from "@tanstack/react-query";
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
    // biome-ignore lint/style/noNonNullAssertion: gated by `enabled`
    input!,
    {
      enabled,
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
  useEffect(() => {
    if (!enabled || !input || !query.isSuccess || query.data.length > 0) return;
    const keys = tileKeysForBbox(input);
    if (keys.every((k) => attemptedTiles.has(k))) return;
    for (const k of keys) attemptedTiles.add(k);
    seedRef.current(input);
  }, [enabled, input, query.isSuccess, query.data]);

  return {
    spots: query.data ?? [],
    isLoading: query.isLoading && enabled,
    isError: query.isError,
    seeding,
    zoomedOut: bbox !== null && zoom < MIN_SPOT_ZOOM,
  };
}
```

Note: `input` is recreated each render; the `useEffect` dep works because `query.data` reference only changes on fetch. If the linter complains about `input` in deps causing loops, key the effect on `JSON.stringify(input)` instead — behavior must stay "fire at most once per tileKey" (the `attemptedTiles` set is the real guard).

- [ ] **Step 4: Verify** — `bun run lint && bun run test && bunx tsc --noEmit` (53 tests; hooks are E2E-covered in Task 7).

- [ ] **Step 5: Commit**

```bash
git add src/stores src/hooks && git commit -m "feat: add viewport store, position persistence, and polling spots hook"
```

---

### Task 3: UI primitives

**Files:**
- Create: `src/components/ui/Skeleton.tsx`, `src/components/ui/EmptyState.tsx`, `src/components/ui/ErrorBanner.tsx`, `src/components/ui/BottomSheet.tsx`

(Sanctioned deviation: spec's `Toast.tsx` is deferred to Plan 4 where mutations need it; read-path errors use the inline `ErrorBanner` with last-good data instead.)

- [ ] **Step 1: Skeleton** — `src/components/ui/Skeleton.tsx`:

```tsx
export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-cafe-chip ${className}`} />;
}

export function SpotListSkeleton() {
  return (
    <div className="space-y-3 p-4" data-testid="list-skeleton">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="space-y-2 rounded-xl bg-cafe-surface p-3">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
```

- [ ] **Step 2: EmptyState** — `src/components/ui/EmptyState.tsx`:

```tsx
export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
      <p className="font-semibold text-cafe-ink">{title}</p>
      {hint ? <p className="text-cafe-muted text-sm">{hint}</p> : null}
    </div>
  );
}
```

- [ ] **Step 3: ErrorBanner** — `src/components/ui/ErrorBanner.tsx`:

```tsx
export function ErrorBanner({ message }: { message: string }) {
  return (
    <div className="mx-4 my-2 rounded-lg border border-cafe-terracotta/40 bg-cafe-terracotta/10 px-3 py-2 text-cafe-terracotta text-sm">
      {message}
    </div>
  );
}
```

- [ ] **Step 4: BottomSheet** — `src/components/ui/BottomSheet.tsx` (two snap points, pointer-drag + handle tap):

```tsx
"use client";

import { useCallback, useRef, useState } from "react";

const COLLAPSED_VH = 42;
const EXPANDED_VH = 88;

export function BottomSheet({ children }: { children: React.ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const dragStart = useRef<number | null>(null);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    dragStart.current = e.clientY;
  }, []);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    if (dragStart.current === null) return;
    const dy = e.clientY - dragStart.current;
    dragStart.current = null;
    if (dy < -40) setExpanded(true);
    else if (dy > 40) setExpanded(false);
    else setExpanded((v) => !v); // treat small movement as a tap on the handle
  }, []);

  return (
    <div
      data-testid="bottom-sheet"
      className="fixed inset-x-0 bottom-0 z-[1000] flex flex-col rounded-t-2xl border-cafe-border border-t bg-cafe-surface shadow-[0_-4px_16px_rgba(120,80,40,0.12)] transition-[height] duration-300 lg:hidden"
      style={{ height: `${expanded ? EXPANDED_VH : COLLAPSED_VH}vh` }}
    >
      <button
        type="button"
        aria-label={expanded ? "Collapse list" : "Expand list"}
        className="flex w-full cursor-grab touch-none justify-center py-3"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
      >
        <span className="h-1.5 w-10 rounded-full bg-cafe-border" />
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
    </div>
  );
}
```

- [ ] **Step 5: Verify + commit**

```bash
bun run lint && bun run test && bunx tsc --noEmit
git add src/components/ui && git commit -m "feat: add Warm Café UI primitives (skeleton, empty, error, bottom sheet)"
```

---

### Task 4: Map components

**Files:**
- Create: `src/components/map/MapWrapper.tsx`, `src/components/map/MapView.tsx`, `src/components/map/SpotMarker.tsx`, `src/components/map/ViewportTracker.tsx`

- [ ] **Step 1: ViewportTracker** — `src/components/map/ViewportTracker.tsx`:

```tsx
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
      { south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() },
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
```

- [ ] **Step 2: SpotMarker** — `src/components/map/SpotMarker.tsx` (CircleMarker — no icon assets):

```tsx
"use client";

import { CircleMarker, Tooltip } from "react-leaflet";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";

const SEAT_COLORS: Record<string, string> = {
  empty: "#7a9a65", // sage — seats available
  half: "#c9a24b", // amber
  full: "#b5543d", // terracotta
};
const NO_DATA = "#b8a68e";

export function SpotMarker({
  spot,
  onSelect,
}: {
  spot: SpotWithStatusDTO;
  onSelect: (id: string) => void;
}) {
  const color = spot.status ? (SEAT_COLORS[spot.status.seats] ?? NO_DATA) : NO_DATA;
  return (
    <CircleMarker
      center={[spot.lat, spot.lon]}
      radius={9}
      pathOptions={{ color: "#fffdf9", weight: 2, fillColor: color, fillOpacity: 0.95 }}
      eventHandlers={{ click: () => onSelect(spot.id) }}
    >
      <Tooltip direction="top" offset={[0, -8]}>
        {spot.name}
      </Tooltip>
    </CircleMarker>
  );
}
```

- [ ] **Step 3: MapView** — `src/components/map/MapView.tsx`:

```tsx
"use client";

import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer } from "react-leaflet";
import { loadMapPosition } from "@/hooks/useLastMapPosition";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { SpotMarker } from "./SpotMarker";
import { ViewportTracker } from "./ViewportTracker";

export default function MapView({
  spots,
  onSelectSpot,
}: {
  spots: SpotWithStatusDTO[];
  onSelectSpot: (id: string) => void;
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
    </MapContainer>
  );
}
```

- [ ] **Step 4: MapWrapper** — `src/components/map/MapWrapper.tsx` (the ssr:false boundary MUST itself be a client component in Next 15+):

```tsx
"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/Skeleton";

export const MapWrapper = dynamic(() => import("./MapView"), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});
```

- [ ] **Step 5: Verify + commit** — `bun run lint && bun run test && bunx tsc --noEmit && bun run build` (build proves no SSR import of leaflet).

```bash
git add src/components/map && git commit -m "feat: add Leaflet map components with viewport tracking"
```

---

### Task 5: List components

**Files:**
- Create: `src/components/spots/StatusPill.tsx`, `src/components/spots/FreshnessDot.tsx`, `src/components/spots/SpotListItem.tsx`, `src/components/spots/SpotList.tsx`

- [ ] **Step 1: StatusPill** — `src/components/spots/StatusPill.tsx`:

```tsx
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";

const SEAT_LABEL = { empty: "○ Empty", half: "◐ Half full", full: "● Full" } as const;
const SEAT_CLASS = {
  empty: "bg-cafe-sage/15 text-cafe-sage",
  half: "bg-cafe-amber/15 text-cafe-amber",
  full: "bg-cafe-terracotta/15 text-cafe-terracotta",
} as const;
const NOISE_LABEL = { quiet: "Quiet", moderate: "Moderate", loud: "Loud" } as const;

export function StatusPill({ status }: { status: SpotWithStatusDTO["status"] }) {
  if (!status) {
    return (
      <span className="rounded-full bg-cafe-chip px-2 py-0.5 text-cafe-faint text-xs">
        No recent reports
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-1.5 text-xs">
      <span className={`rounded-full px-2 py-0.5 font-medium ${SEAT_CLASS[status.seats]}`}>
        {SEAT_LABEL[status.seats]}
      </span>
      <span className="rounded-full bg-cafe-chip px-2 py-0.5 text-cafe-muted">
        {NOISE_LABEL[status.noise]}
      </span>
      <span className="rounded-full bg-cafe-chip px-2 py-0.5 text-cafe-muted">
        {status.outlets === "yes" ? "⚡ Outlets" : "No outlets"}
      </span>
    </span>
  );
}
```

- [ ] **Step 2: FreshnessDot** — `src/components/spots/FreshnessDot.tsx`:

```tsx
"use client";

import { freshnessLabel, isStaleDisplay } from "@/lib/freshness";

export function FreshnessDot({ lastReportAt, reportCount }: { lastReportAt: Date; reportCount: number }) {
  const now = new Date();
  const stale = isStaleDisplay(lastReportAt, now);
  return (
    <span className="flex items-center gap-1 text-cafe-faint text-xs">
      <span
        className={`inline-block h-1.5 w-1.5 rounded-full ${stale ? "bg-cafe-faint" : "bg-cafe-sage"}`}
      />
      {freshnessLabel(lastReportAt, now)} · {reportCount} report{reportCount === 1 ? "" : "s"}
    </span>
  );
}
```

- [ ] **Step 3: SpotListItem** — `src/components/spots/SpotListItem.tsx`:

```tsx
"use client";

import { haversineMeters } from "@/lib/geo";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { FreshnessDot } from "./FreshnessDot";
import { StatusPill } from "./StatusPill";

function distanceLabel(m: number): string {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

export function SpotListItem({
  spot,
  origin,
  onSelect,
}: {
  spot: SpotWithStatusDTO;
  origin: { lat: number; lon: number } | null;
  onSelect: (id: string) => void;
}) {
  const distance = origin
    ? distanceLabel(haversineMeters(origin.lat, origin.lon, spot.lat, spot.lon))
    : null;
  return (
    <button
      type="button"
      data-testid="spot-list-item"
      onClick={() => onSelect(spot.id)}
      className="w-full rounded-xl bg-cafe-bg p-3 text-left transition-colors hover:bg-cafe-chip"
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-semibold text-cafe-ink text-sm">{spot.name}</span>
        {distance ? <span className="shrink-0 text-cafe-muted text-xs">{distance}</span> : null}
      </div>
      <div className="mt-1.5">
        <StatusPill status={spot.status} />
      </div>
      {spot.status ? (
        <div className="mt-1.5">
          <FreshnessDot lastReportAt={spot.status.lastReportAt} reportCount={spot.status.reportCount} />
        </div>
      ) : null}
    </button>
  );
}
```

- [ ] **Step 4: SpotList** — `src/components/spots/SpotList.tsx` (owns all list states):

```tsx
"use client";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorBanner } from "@/components/ui/ErrorBanner";
import { SpotListSkeleton } from "@/components/ui/Skeleton";
import { sortByDistance } from "@/lib/geo";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { SpotListItem } from "./SpotListItem";

export function SpotList({
  spots,
  isLoading,
  isError,
  seeding,
  zoomedOut,
  origin,
  onSelect,
}: {
  spots: SpotWithStatusDTO[];
  isLoading: boolean;
  isError: boolean;
  seeding: boolean;
  zoomedOut: boolean;
  origin: { lat: number; lon: number } | null;
  onSelect: (id: string) => void;
}) {
  if (zoomedOut) {
    return <EmptyState title="Zoom in to see spots" hint="Spots load at street level" />;
  }
  if (isLoading) return <SpotListSkeleton />;

  const sorted = origin ? sortByDistance(spots, origin) : spots;
  return (
    <div className="space-y-2 p-4 pt-2">
      {isError ? <ErrorBanner message="Couldn't refresh — showing last known data" /> : null}
      {seeding ? (
        <p className="px-1 text-cafe-muted text-sm" data-testid="seeding-notice">
          Finding spots near you…
        </p>
      ) : null}
      {sorted.length === 0 && !seeding ? (
        <EmptyState
          title="No spots here yet"
          hint="Adding your own spot arrives in the next update"
        />
      ) : (
        sorted.map((s) => <SpotListItem key={s.id} spot={s} origin={origin} onSelect={onSelect} />)
      )}
    </div>
  );
}
```

- [ ] **Step 5: Verify + commit**

```bash
bun run lint && bun run test && bunx tsc --noEmit
git add src/components/spots && git commit -m "feat: add spot list components with status pills and freshness"
```

---

### Task 6: Home page assembly

**Files:**
- Create: `src/components/home/HomeClient.tsx`
- Modify: `src/app/page.tsx` (full replacement)
- Delete: `public/next.svg`, `public/vercel.svg`, `public/file.svg`, `public/globe.svg`, `public/window.svg`

- [ ] **Step 1: HomeClient** — `src/components/home/HomeClient.tsx`:

```tsx
"use client";

import { useCallback } from "react";
import { MapWrapper } from "@/components/map/MapWrapper";
import { SpotList } from "@/components/spots/SpotList";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { clientEnv } from "@/env.client";
import { useViewportSpots } from "@/hooks/useViewportSpots";
import { useViewportStore } from "@/stores/viewport.store";

export function HomeClient() {
  const { spots, isLoading, isError, seeding, zoomedOut } = useViewportSpots();
  const bbox = useViewportStore((s) => s.bbox);
  // list distances are measured from the viewport center until geolocation lands (Plan 4)
  const origin = bbox
    ? { lat: (bbox.south + bbox.north) / 2, lon: (bbox.west + bbox.east) / 2 }
    : null;

  const onSelect = useCallback((id: string) => {
    // detail page arrives in Plan 4; navigation is wired there
    console.debug("spot selected:", id);
  }, []);

  const list = (
    <SpotList
      spots={spots}
      isLoading={isLoading}
      isError={isError}
      seeding={seeding}
      zoomedOut={zoomedOut}
      origin={origin}
      onSelect={onSelect}
    />
  );

  return (
    <div className="relative h-dvh w-full overflow-hidden">
      <div className="absolute inset-0">
        <MapWrapper spots={spots} onSelectSpot={onSelect} />
      </div>

      {/* floating logo chip */}
      <div className="absolute top-4 left-4 z-[1000] rounded-full border border-cafe-border bg-cafe-surface px-3 py-1.5 font-bold text-cafe-primary text-sm shadow-md">
        ☕ {clientEnv.NEXT_PUBLIC_APP_NAME}
      </div>

      {/* desktop: floating list panel (user-validated layout B) */}
      <div className="absolute top-4 right-4 bottom-4 z-[1000] hidden w-[360px] overflow-y-auto rounded-xl border border-cafe-border bg-cafe-surface/95 shadow-lg backdrop-blur lg:block">
        <p className="px-4 pt-3 font-semibold text-cafe-muted text-xs uppercase tracking-wide">
          {spots.length} spot{spots.length === 1 ? "" : "s"} nearby
        </p>
        {list}
      </div>

      {/* mobile: draggable bottom sheet (user-validated layout A) */}
      <BottomSheet>{list}</BottomSheet>
    </div>
  );
}
```

- [ ] **Step 2: Replace page** — `src/app/page.tsx` (full file):

```tsx
import { HomeClient } from "@/components/home/HomeClient";

export default function Home() {
  return <HomeClient />;
}
```

- [ ] **Step 3: Delete scaffold assets**

```bash
rm public/next.svg public/vercel.svg public/file.svg public/globe.svg public/window.svg
```

- [ ] **Step 4: Visual sanity** — `bun run dev`, open http://localhost:3000: map centered on Manila, warm-café logo chip, markers appear (Neon has seeded spots), list populates in the sheet (mobile width) / floating panel (desktop width). Stop server.

- [ ] **Step 5: Verify + commit** — `bun run lint && bun run test && bunx tsc --noEmit && bun run build`.

```bash
git add -A && git commit -m "feat: assemble home page — map, list, responsive layout"
```

---

### Task 7: E2E coverage

**Files:**
- Modify: `tests/e2e/smoke.spec.ts` → replace with `tests/e2e/home.spec.ts` (richer)

- [ ] **Step 1: Rewrite E2E** — delete `tests/e2e/smoke.spec.ts`, create `tests/e2e/home.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

// Dev server hits the real Neon DB (seeded with Manila spots in Plan 2) and the
// default map center is Manila — so real data renders without any mocking.
test("home page loads the map with attribution", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect(page.locator(".leaflet-control-attribution")).toContainText("OpenStreetMap");
});

test("logo chip shows the app name", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("SeatSignal")).toBeVisible();
});

test("list populates with seeded Manila spots", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("spot-list-item").first()).toBeVisible({ timeout: 20_000 });
});

test("markers render on the map", async ({ page }) => {
  await page.goto("/");
  // CircleMarkers render as SVG paths inside the overlay pane
  await expect(page.locator(".leaflet-overlay-pane path").first()).toBeVisible({
    timeout: 20_000,
  });
});

test("mobile shows the bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByTestId("bottom-sheet")).toBeVisible();
});
```

- [ ] **Step 2: Run** — `bun run test:e2e` → 5 passed (needs `.env.local`; dev server picks it up automatically).

- [ ] **Step 3: Commit**

```bash
git add tests/e2e && git commit -m "test: replace smoke with home-page e2e coverage"
```

---

### Task 8: Plan 3 acceptance

**Files:** none (verification only)

- [ ] **Step 1: Full gate**

```bash
bun run lint && bun run test && bunx tsc --noEmit && bun run build && bun run test:e2e
```

Expected: 53 unit tests, 5 e2e tests, all green.

- [ ] **Step 2: Clean tree** — `git status --short` → empty.

---

## Out of scope (later plans)

- Plan 4: spot detail page + navigation from `onSelect`, check-in flow + Toast, `rateLimitedProcedure`, geolocation near-me (origin switches from viewport-center to user coords), add-spot flow
- Plan 5: cleanup cron, WAF rule, Vercel deploy
