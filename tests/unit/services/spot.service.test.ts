import { describe, expect, it, vi } from "vitest";
import type { Report, Spot } from "@/server/db/schema";
import type { OverpassClient } from "@/server/gateways/overpass.client";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import type { SpotRepository } from "@/server/repositories/spot.repository";
import { SpotService } from "@/server/services/spot.service";

const NOW = new Date("2026-06-06T12:00:00Z");
const clock = () => NOW;
const VIEWPORT = {
  south: 14.6,
  west: 120.95,
  north: 14.65,
  east: 121.0,
  zoom: 15,
};

function spot(id: string, name: string): Spot {
  return {
    id,
    osmId: null,
    osmType: null,
    source: "user",
    amenity: "cafe",
    name,
    lat: 14.61,
    lon: 120.96,
    address: null,
    createdIpHash: null,
    createdAt: new Date("2026-06-01T00:00:00Z"),
  };
}

function reportRow(spotId: string, minutesAgo: number): Report {
  return {
    id: 1,
    spotId,
    seats: "half",
    noise: "quiet",
    outlets: "yes",
    deviceId: "secret-device",
    ipHash: "secret-hash",
    reporterLat: 14.61,
    reporterLon: 120.96,
    createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  };
}

function makeService(overrides: {
  spots?: Partial<SpotRepository>;
  reports?: Partial<ReportRepository>;
  tiles?: Partial<SeededTileRepository>;
  overpass?: Partial<OverpassClient>;
}) {
  const spotRepo = {
    findById: vi.fn().mockResolvedValue(undefined),
    findWithinBounds: vi.fn().mockResolvedValue([]),
    upsertManyByOsmId: vi.fn().mockResolvedValue(0),
    insertOne: vi.fn(),
    countUserSpotsForIpSince: vi.fn().mockResolvedValue(0),
    ...overrides.spots,
  } as unknown as SpotRepository;
  const reportRepo = {
    findActiveForSpots: vi.fn().mockResolvedValue([]),
    ...overrides.reports,
  } as unknown as ReportRepository;
  const tileRepo = {
    findFreshKeys: vi.fn().mockResolvedValue([]),
    markSeeded: vi.fn().mockResolvedValue(undefined),
    ...overrides.tiles,
  } as unknown as SeededTileRepository;
  const overpass = {
    fetchStudySpots: vi.fn().mockResolvedValue([]),
    ...overrides.overpass,
  } as unknown as OverpassClient;
  return {
    service: new SpotService(spotRepo, reportRepo, tileRepo, overpass, clock),
    spotRepo,
    reportRepo,
    tileRepo,
    overpass,
  };
}

describe("SpotService.listInBounds", () => {
  it("returns [] below the zoom guard without touching the db", async () => {
    const { service, spotRepo } = makeService({});
    expect(await service.listInBounds({ ...VIEWPORT, zoom: 12 })).toEqual([]);
    expect(spotRepo.findWithinBounds).not.toHaveBeenCalled();
  });

  it("aggregates fresh reports into DTO status with ONE reports query", async () => {
    const a = spot("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Has Reports");
    const b = spot("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "No Reports");
    const { service, reportRepo } = makeService({
      spots: { findWithinBounds: vi.fn().mockResolvedValue([a, b]) },
      reports: {
        findActiveForSpots: vi.fn().mockResolvedValue([reportRow(a.id, 10)]),
      },
    });
    const dtos = await service.listInBounds(VIEWPORT);
    expect(reportRepo.findActiveForSpots).toHaveBeenCalledTimes(1);
    expect(reportRepo.findActiveForSpots).toHaveBeenCalledWith(
      [a.id, b.id],
      NOW,
    );
    expect(dtos.find((d) => d.id === a.id)?.status?.seats).toBe("half");
    expect(dtos.find((d) => d.id === b.id)?.status).toBeNull();
  });

  it("DTOs never contain abuse columns", async () => {
    const a = spot("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Has Reports");
    const { service } = makeService({
      spots: { findWithinBounds: vi.fn().mockResolvedValue([a]) },
      reports: {
        findActiveForSpots: vi.fn().mockResolvedValue([reportRow(a.id, 10)]),
      },
    });
    const json = JSON.stringify(await service.listInBounds(VIEWPORT));
    expect(json).not.toContain("secret-device");
    expect(json).not.toContain("secret-hash");
    expect(json).not.toContain("deviceId");
    expect(json).not.toContain("ipHash");
  });

  it("skips the reports query when no spots are in view", async () => {
    const { service, reportRepo } = makeService({});
    expect(await service.listInBounds(VIEWPORT)).toEqual([]);
    expect(reportRepo.findActiveForSpots).not.toHaveBeenCalled();
  });
});

describe("SpotService.getById", () => {
  it("returns null for unknown id", async () => {
    const { service } = makeService({});
    expect(
      await service.getById("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"),
    ).toBeNull();
  });

  it("returns DTO with aggregated status", async () => {
    const a = spot("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Solo");
    const { service } = makeService({
      spots: { findById: vi.fn().mockResolvedValue(a) },
      reports: {
        findActiveForSpots: vi.fn().mockResolvedValue([reportRow(a.id, 5)]),
      },
    });
    const dto = await service.getById(a.id);
    expect(dto?.name).toBe("Solo");
    expect(dto?.status?.reportCount).toBe(1);
  });
});

describe("SpotService.addUserSpot", () => {
  const ADD = {
    name: "My Study Nook",
    lat: 14.61,
    lon: 120.96,
    amenity: "cafe" as const,
  };

  it("inserts a user spot with the creator hash and returns a DTO", async () => {
    const insertOne = vi.fn().mockResolvedValue({
      ...spot("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "My Study Nook"),
      createdIpHash: "ip-1",
    });
    const { service } = makeService({ spots: { insertOne } });
    const dto = await service.addUserSpot(ADD, "ip-1");
    expect(insertOne).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "user",
        createdIpHash: "ip-1",
        name: "My Study Nook",
      }),
    );
    expect(dto.status).toBeNull();
    expect(JSON.stringify(dto)).not.toContain("ip-1");
  });

  it("rejects when within 30m of an existing spot", async () => {
    const existing = spot("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "Existing");
    existing.lat = ADD.lat;
    existing.lon = ADD.lon;
    const { service } = makeService({
      spots: { findWithinBounds: vi.fn().mockResolvedValue([existing]) },
    });
    await expect(service.addUserSpot(ADD, "ip-1")).rejects.toMatchObject({
      code: "CONFLICT",
    });
  });

  it("dedupes at high latitudes where lon degrees shrink", async () => {
    // 66°N: 28m east ≈ 0.00062° lon — outside a naive 0.0006° bbox
    const existing = spot(
      "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      "Arctic Cafe",
    );
    existing.lat = 66.0;
    existing.lon = 25.0;
    const findWithinBounds = vi.fn().mockResolvedValue([existing]);
    const { service } = makeService({ spots: { findWithinBounds } });
    await expect(
      service.addUserSpot(
        { name: "Dup", lat: 66.0, lon: 25.00062, amenity: "cafe" },
        "ip-x",
      ),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    // and the scan bbox itself must include the 28m neighbor
    const bbox = findWithinBounds.mock.calls[0][0];
    expect(bbox.east - 25.00062).toBeGreaterThan(0);
  });

  it("enforces the hourly per-IP add cap", async () => {
    const { service } = makeService({
      spots: { countUserSpotsForIpSince: vi.fn().mockResolvedValue(3) },
    });
    await expect(service.addUserSpot(ADD, "ip-1")).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });
});

describe("SpotService.seedViewport", () => {
  it("short-circuits below the zoom guard", async () => {
    const { service, overpass } = makeService({});
    expect(await service.seedViewport({ ...VIEWPORT, zoom: 11 })).toEqual({
      seeded: 0,
      cached: true,
    });
    expect(overpass.fetchStudySpots).not.toHaveBeenCalled();
  });

  it("short-circuits when every tile is fresh", async () => {
    const { service, overpass } = makeService({
      tiles: {
        findFreshKeys: vi
          .fn()
          .mockImplementation((keys: string[]) => Promise.resolve(keys)),
      },
    });
    expect(await service.seedViewport(VIEWPORT)).toEqual({
      seeded: 0,
      cached: true,
    });
    expect(overpass.fetchStudySpots).not.toHaveBeenCalled();
  });

  it("fetches, upserts, and marks stale tiles seeded", async () => {
    const upsert = vi.fn().mockResolvedValue(2);
    const markSeeded = vi.fn().mockResolvedValue(undefined);
    const { service, overpass } = makeService({
      spots: { upsertManyByOsmId: upsert },
      tiles: { findFreshKeys: vi.fn().mockResolvedValue([]), markSeeded },
      overpass: {
        fetchStudySpots: vi.fn().mockResolvedValue([
          {
            osmId: 1,
            osmType: "node",
            name: "A",
            lat: 14.61,
            lon: 120.96,
            amenity: "cafe",
            address: null,
          },
          {
            osmId: 2,
            osmType: "way",
            name: "B",
            lat: 14.62,
            lon: 120.97,
            amenity: "library",
            address: "X St",
          },
        ]),
      },
    });
    expect(await service.seedViewport(VIEWPORT)).toEqual({
      seeded: 2,
      cached: false,
    });
    expect(overpass.fetchStudySpots).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith([
      expect.objectContaining({
        osmId: 1,
        osmType: "node",
        source: "osm",
        amenity: "cafe",
        name: "A",
      }),
      expect.objectContaining({
        osmId: 2,
        osmType: "way",
        source: "osm",
        amenity: "library",
        address: "X St",
      }),
    ]);
    expect(markSeeded).toHaveBeenCalledWith(
      expect.arrayContaining(["14.6:120.95"]),
      NOW,
    );
  });

  it("swallows Overpass failures and reports cached (graceful degrade)", async () => {
    const markSeeded = vi.fn();
    const { service } = makeService({
      tiles: { findFreshKeys: vi.fn().mockResolvedValue([]), markSeeded },
      overpass: {
        fetchStudySpots: vi.fn().mockRejectedValue(new Error("503")),
      },
    });
    expect(await service.seedViewport(VIEWPORT)).toEqual({
      seeded: 0,
      cached: true,
    });
    expect(markSeeded).not.toHaveBeenCalled(); // failed seed must NOT mark tiles fresh
  });
});
