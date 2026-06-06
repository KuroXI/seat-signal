import { TRPCError } from "@trpc/server";
import { describe, expect, it, vi } from "vitest";
import type { Report, Spot } from "@/server/db/schema";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SpotRepository } from "@/server/repositories/spot.repository";
import { ReportService } from "@/server/services/report.service";

const NOW = new Date("2026-06-07T12:00:00Z");
const clock = () => NOW;
const SPOT: Spot = {
  id: "11111111-1111-4111-8111-111111111111",
  osmId: null,
  osmType: null,
  source: "user",
  amenity: "cafe",
  name: "Test Cafe",
  lat: 14.6,
  lon: 120.98,
  address: null,
  createdIpHash: null,
  createdAt: new Date("2026-06-01T00:00:00Z"),
};
const ACTOR = { deviceId: "dev-1", ipHash: "ip-1" };
const INPUT = {
  spotId: SPOT.id,
  seats: "half",
  noise: "quiet",
  outlets: "yes",
} as const;

function reportRow(overrides: Partial<Report> = {}): Report {
  return {
    id: 1,
    spotId: SPOT.id,
    seats: "half",
    noise: "quiet",
    outlets: "yes",
    deviceId: "dev-1",
    ipHash: "ip-1",
    reporterLat: null,
    reporterLon: null,
    createdAt: new Date(NOW.getTime() - 60_000),
    ...overrides,
  };
}

function makeService(
  overrides: {
    spots?: Partial<SpotRepository>;
    reports?: Partial<ReportRepository>;
  } = {},
) {
  const spotRepo = {
    findById: vi.fn().mockResolvedValue(SPOT),
    ...overrides.spots,
  } as unknown as SpotRepository;
  const reportRepo = {
    insert: vi
      .fn()
      .mockImplementation((row) =>
        Promise.resolve(reportRow({ id: 99, ...row, createdAt: NOW })),
      ),
    findActiveForSpots: vi
      .fn()
      .mockResolvedValue([reportRow({ id: 99, createdAt: NOW })]),
    findRecentForSpot: vi.fn().mockResolvedValue([]),
    findLatestForDeviceAtSpot: vi.fn().mockResolvedValue(undefined),
    countForSpotSince: vi.fn().mockResolvedValue(0),
    countForIpSince: vi.fn().mockResolvedValue(0),
    ...overrides.reports,
  } as unknown as ReportRepository;
  return {
    service: new ReportService(reportRepo, spotRepo, clock),
    spotRepo,
    reportRepo,
  };
}

describe("ReportService.submit", () => {
  it("happy path inserts with actor signals and returns recomputed status", async () => {
    const { service, reportRepo } = makeService();
    const result = await service.submit(INPUT, ACTOR);
    expect(reportRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        spotId: SPOT.id,
        seats: "half",
        deviceId: "dev-1",
        ipHash: "ip-1",
      }),
    );
    expect(result.suppressed).toBe(false);
    expect(result.status?.seats).toBe("half");
  });

  it("rejects unknown spots with NOT_FOUND", async () => {
    const { service } = makeService({
      spots: { findById: vi.fn().mockResolvedValue(undefined) },
    });
    await expect(service.submit(INPUT, ACTOR)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("rejects reporters more than 500m away when coords are provided", async () => {
    const { service } = makeService();
    await expect(
      service.submit(
        { ...INPUT, reporterLat: 14.7, reporterLon: 120.98 },
        ACTOR,
      ),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("allows submissions without coords (geolocation denied)", async () => {
    const { service } = makeService();
    await expect(service.submit(INPUT, ACTOR)).resolves.toBeTruthy();
  });

  it("suppresses identical resubmission within the cooldown as a silent no-op", async () => {
    const { service, reportRepo } = makeService({
      reports: {
        findLatestForDeviceAtSpot: vi
          .fn()
          .mockResolvedValue(
            reportRow({ createdAt: new Date(NOW.getTime() - 60_000) }),
          ),
      },
    });
    const result = await service.submit(INPUT, ACTOR);
    expect(result.suppressed).toBe(true);
    expect(reportRepo.insert).not.toHaveBeenCalled();
  });

  it("rejects DIFFERENT values within the cooldown with TOO_MANY_REQUESTS", async () => {
    const { service } = makeService({
      reports: {
        findLatestForDeviceAtSpot: vi.fn().mockResolvedValue(
          reportRow({
            seats: "full",
            createdAt: new Date(NOW.getTime() - 60_000),
          }),
        ),
      },
    });
    await expect(service.submit(INPUT, ACTOR)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });

  it("allows resubmission after the cooldown", async () => {
    const { service } = makeService({
      reports: {
        findLatestForDeviceAtSpot: vi
          .fn()
          .mockResolvedValue(
            reportRow({ createdAt: new Date(NOW.getTime() - 3 * 60_000) }),
          ),
      },
    });
    const result = await service.submit(INPUT, ACTOR);
    expect(result.suppressed).toBe(false);
  });

  it("enforces the per-spot hourly cap", async () => {
    const { service } = makeService({
      reports: { countForSpotSince: vi.fn().mockResolvedValue(10) },
    });
    await expect(service.submit(INPUT, ACTOR)).rejects.toMatchObject({
      code: "TOO_MANY_REQUESTS",
    });
  });

  it("skips device checks when deviceId is null", async () => {
    const { service, reportRepo } = makeService();
    const result = await service.submit(INPUT, {
      deviceId: null,
      ipHash: "ip-1",
    });
    expect(result.suppressed).toBe(false);
    expect(reportRepo.findLatestForDeviceAtSpot).not.toHaveBeenCalled();
  });
});

describe("ReportService.getHistory", () => {
  it("returns DTOs newest-first with stale flags and no abuse columns", async () => {
    const { service } = makeService({
      reports: {
        findRecentForSpot: vi.fn().mockResolvedValue([
          reportRow({
            id: 2,
            createdAt: new Date(NOW.getTime() - 5 * 60_000),
          }),
          reportRow({
            id: 1,
            createdAt: new Date(NOW.getTime() - 120 * 60_000),
          }),
        ]),
      },
    });
    const history = await service.getHistory(SPOT.id);
    expect(history.map((h) => h.id)).toEqual([2, 1]);
    expect(history[0]?.isStale).toBe(false);
    expect(history[1]?.isStale).toBe(true);
    expect(JSON.stringify(history)).not.toContain("ipHash");
  });
});

describe("ReportService.countIpReportsSince", () => {
  it("delegates to the repository", async () => {
    const { service } = makeService({
      reports: { countForIpSince: vi.fn().mockResolvedValue(7) },
    });
    expect(await service.countIpReportsSince("ip-1", NOW)).toBe(7);
  });
});
