import { describe, expect, it } from "vitest";
import type { Spot } from "@/server/db/schema";
import type { AggregatedStatus } from "@/server/domain/status";
import { toSpotDTO } from "@/server/domain/spot.dto";

const SPOT: Spot = {
  id: "11111111-1111-4111-8111-111111111111",
  osmId: 1234567890,
  osmType: "node",
  source: "osm",
  amenity: "cafe",
  name: "Kape Tala",
  lat: 14.5991,
  lon: 120.9839,
  address: "Taft Avenue",
  createdIpHash: "secret-creator-hash",
  createdAt: new Date("2026-06-01T00:00:00Z"),
};

const STATUS: AggregatedStatus = {
  seats: "half",
  noise: "quiet",
  outlets: "yes",
  reportCount: 3,
  lastReportAt: new Date("2026-06-06T11:55:00Z"),
  confidence: "medium",
};

describe("toSpotDTO", () => {
  it("maps display fields and attaches status", () => {
    const dto = toSpotDTO(SPOT, STATUS);
    expect(dto).toEqual({
      id: SPOT.id,
      name: "Kape Tala",
      amenity: "cafe",
      source: "osm",
      lat: 14.5991,
      lon: 120.9839,
      address: "Taft Avenue",
      status: STATUS,
    });
  });

  it("carries null status for spots without fresh reports", () => {
    expect(toSpotDTO(SPOT, null).status).toBeNull();
  });

  it("never exposes internal columns (osmId, osmType, createdAt)", () => {
    const dto = toSpotDTO(SPOT, STATUS) as Record<string, unknown>;
    expect(dto.osmId).toBeUndefined();
    expect(dto.osmType).toBeUndefined();
    expect(dto.createdAt).toBeUndefined();
    expect(dto.createdIpHash).toBeUndefined();
    expect(JSON.stringify(dto)).not.toContain("secret-creator-hash");
  });
});
