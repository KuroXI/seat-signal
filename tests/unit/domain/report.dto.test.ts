import { describe, expect, it } from "vitest";
import type { Report } from "@/server/db/schema";
import { toReportDTO } from "@/server/domain/report.dto";

const NOW = new Date("2026-06-07T12:00:00Z");

function row(minutesAgo: number): Report {
  return {
    id: 7,
    spotId: "11111111-1111-4111-8111-111111111111",
    seats: "half",
    noise: "quiet",
    outlets: "yes",
    deviceId: "secret-device",
    ipHash: "secret-hash",
    reporterLat: 14.6,
    reporterLon: 120.98,
    createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  };
}

describe("toReportDTO", () => {
  it("maps display fields and flags fresh reports", () => {
    const dto = toReportDTO(row(10), NOW);
    expect(dto).toEqual({
      id: 7,
      seats: "half",
      noise: "quiet",
      outlets: "yes",
      createdAt: row(10).createdAt,
      isStale: false,
    });
  });

  it("flags reports older than the TTL as stale", () => {
    expect(toReportDTO(row(91), NOW).isStale).toBe(true);
    expect(toReportDTO(row(90), NOW).isStale).toBe(true);
  });

  it("never exposes abuse columns", () => {
    const json = JSON.stringify(toReportDTO(row(5), NOW));
    expect(json).not.toContain("secret");
    expect(json).not.toContain("deviceId");
    expect(json).not.toContain("ipHash");
    expect(json).not.toContain("reporterLat");
  });
});
