import { describe, expect, it } from "vitest";
import {
  haversineMeters,
  snapBboxToTileGrid,
  sortByDistance,
  tileKeysForBbox,
} from "@/lib/geo";

describe("haversineMeters", () => {
  it("zero distance for identical points", () => {
    expect(haversineMeters(14.5995, 120.9842, 14.5995, 120.9842)).toBe(0);
  });

  it("known distance: Manila City Hall to Rizal Park ≈ 700m", () => {
    const d = haversineMeters(14.5896, 120.9816, 14.5832, 120.9794);
    expect(d).toBeGreaterThan(600);
    expect(d).toBeLessThan(850);
  });

  it("symmetric", () => {
    const a = haversineMeters(14.6, 121.0, 14.7, 121.1);
    const b = haversineMeters(14.7, 121.1, 14.6, 121.0);
    expect(a).toBeCloseTo(b, 6);
  });
});

describe("snapBboxToTileGrid", () => {
  it("expands bbox outward to 0.05° grid lines", () => {
    const snapped = snapBboxToTileGrid({
      south: 14.612,
      west: 120.973,
      north: 14.638,
      east: 121.012,
    });
    expect(snapped).toEqual({
      south: 14.6,
      west: 120.95,
      north: 14.65,
      east: 121.05,
    });
  });

  it("already-aligned bbox is unchanged", () => {
    const b = { south: 14.6, west: 120.95, north: 14.65, east: 121.0 };
    expect(snapBboxToTileGrid(b)).toEqual(b);
  });

  it("aligned bbox with float-hostile values is unchanged (0.15 is not IEEE-exact)", () => {
    const b = { south: 0.15, west: 0.3, north: 0.2, east: 0.35 };
    expect(snapBboxToTileGrid(b)).toEqual(b);
  });

  it("aligned negative-coordinate bbox (Melbourne) is unchanged", () => {
    const b = { south: -37.85, west: 144.9, north: -37.8, east: 144.95 };
    expect(snapBboxToTileGrid(b)).toEqual(b);
  });
});

describe("tileKeysForBbox", () => {
  it("single tile for a bbox inside one cell", () => {
    expect(
      tileKeysForBbox({
        south: 14.612,
        west: 120.962,
        north: 14.638,
        east: 120.988,
      }),
    ).toEqual(["14.6:120.95"]);
  });

  it("2x2 tiles when bbox spans grid lines", () => {
    const keys = tileKeysForBbox({
      south: 14.612,
      west: 120.973,
      north: 14.662,
      east: 121.012,
    });
    expect(keys.sort()).toEqual(
      ["14.6:120.95", "14.6:121", "14.65:120.95", "14.65:121"].sort(),
    );
  });

  it("throws on absurdly large bboxes instead of generating millions of keys", () => {
    expect(() =>
      tileKeysForBbox({ south: -90, west: -180, north: 90, east: 180 }),
    ).toThrow(/too large/);
  });
});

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
