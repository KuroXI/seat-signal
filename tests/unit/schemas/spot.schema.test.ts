import { describe, expect, it } from "vitest";
import { viewportSchema } from "@/server/schemas/spot.schema";

const BBOX = { south: 14.58, west: 120.97, north: 14.6, east: 121.0 };

describe("viewportSchema", () => {
  it("accepts fractional zoom (MapLibre reports e.g. 14.73)", () => {
    expect(viewportSchema.safeParse({ ...BBOX, zoom: 14.730278527652363 }).success).toBe(true);
  });

  it("accepts integer zoom", () => {
    expect(viewportSchema.safeParse({ ...BBOX, zoom: 15 }).success).toBe(true);
  });

  it("rejects out-of-range zoom and inverted bboxes", () => {
    expect(viewportSchema.safeParse({ ...BBOX, zoom: 23 }).success).toBe(false);
    expect(
      viewportSchema.safeParse({ south: 14.6, west: 121.0, north: 14.58, east: 120.97, zoom: 15 })
        .success,
    ).toBe(false);
  });
});
