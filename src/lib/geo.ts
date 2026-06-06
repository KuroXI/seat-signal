import { TILE_GRID_DEG } from "@/lib/constants";

export type Bbox = { south: number; west: number; north: number; east: number };

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

// ~34% of 0.05° multiples are not IEEE-754 exact (e.g. 0.15/0.05 = 2.9999…),
// so canonicalize the ratio to 9 decimals before flooring/ceiling.
function gridSteps(value: number): number {
  return Math.round((value / TILE_GRID_DEG) * 1e9) / 1e9;
}
function snapDown(value: number): number {
  return Number((Math.floor(gridSteps(value)) * TILE_GRID_DEG).toFixed(2));
}
function snapUp(value: number): number {
  return Number((Math.ceil(gridSteps(value)) * TILE_GRID_DEG).toFixed(2));
}

export function snapBboxToTileGrid(bbox: Bbox): Bbox {
  return {
    south: snapDown(bbox.south),
    west: snapDown(bbox.west),
    north: snapUp(bbox.north),
    east: snapUp(bbox.east),
  };
}

export function tileKey(south: number, west: number): string {
  // Number() normalizes "121.00" → "121" so keys are canonical.
  return `${Number(south.toFixed(2))}:${Number(west.toFixed(2))}`;
}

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

export function tileKeysForBbox(bbox: Bbox): string[] {
  const snapped = snapBboxToTileGrid(bbox);

  // Generous for zoom>=13 viewports; protects against unguarded callers.
  const MAX_TILE_KEYS = 1000;
  const latCount = Math.round((snapped.north - snapped.south) / TILE_GRID_DEG);
  const lonCount = Math.round((snapped.east - snapped.west) / TILE_GRID_DEG);
  if (latCount * lonCount > MAX_TILE_KEYS) {
    throw new Error(
      `tileKeysForBbox: bbox too large (${latCount * lonCount} tiles)`,
    );
  }

  const keys: string[] = [];
  for (
    let s = snapped.south;
    s < snapped.north - 1e-9; // - 1e-9 guards against float comparison overshoot at the north boundary
    s = Number((s + TILE_GRID_DEG).toFixed(2))
  ) {
    for (
      let w = snapped.west;
      w < snapped.east - 1e-9; // - 1e-9 guards against float comparison overshoot at the east boundary
      w = Number((w + TILE_GRID_DEG).toFixed(2))
    ) {
      keys.push(tileKey(s, w));
    }
  }
  return keys;
}
