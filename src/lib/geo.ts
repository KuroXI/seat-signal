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

// Round to the grid without floating-point drift (0.05° steps → 2 decimals is safe).
function snapDown(value: number): number {
  return Number((Math.floor(value / TILE_GRID_DEG) * TILE_GRID_DEG).toFixed(2));
}
function snapUp(value: number): number {
  return Number((Math.ceil(value / TILE_GRID_DEG) * TILE_GRID_DEG).toFixed(2));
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

export function tileKeysForBbox(bbox: Bbox): string[] {
  const snapped = snapBboxToTileGrid(bbox);
  const keys: string[] = [];
  for (
    let s = snapped.south;
    s < snapped.north - 1e-9;
    s = Number((s + TILE_GRID_DEG).toFixed(2))
  ) {
    for (
      let w = snapped.west;
      w < snapped.east - 1e-9;
      w = Number((w + TILE_GRID_DEG).toFixed(2))
    ) {
      keys.push(tileKey(s, w));
    }
  }
  return keys;
}
