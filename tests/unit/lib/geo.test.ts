import { describe, expect, it } from "vitest";
import { haversineMeters, snapBboxToTileGrid, tileKeysForBbox } from "@/lib/geo";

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
      south: 14.612, west: 120.973, north: 14.638, east: 121.012,
    });
    expect(snapped).toEqual({ south: 14.6, west: 120.95, north: 14.65, east: 121.05 });
  });

  it("already-aligned bbox is unchanged", () => {
    const b = { south: 14.6, west: 120.95, north: 14.65, east: 121.0 };
    expect(snapBboxToTileGrid(b)).toEqual(b);
  });
});

describe("tileKeysForBbox", () => {
  it("single tile for a bbox inside one cell", () => {
    expect(
      tileKeysForBbox({ south: 14.612, west: 120.962, north: 14.638, east: 120.988 }),
    ).toEqual(["14.6:120.95"]);
  });

  it("2x2 tiles when bbox spans grid lines", () => {
    const keys = tileKeysForBbox({
      south: 14.612, west: 120.973, north: 14.662, east: 121.012,
    });
    expect(keys.sort()).toEqual(
      ["14.6:120.95", "14.6:121", "14.65:120.95", "14.65:121"].sort(),
    );
  });
});
