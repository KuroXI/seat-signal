import { describe, expect, it, vi } from "vitest";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import { MaintenanceService } from "@/server/services/maintenance.service";

const NOW = new Date("2026-06-07T12:00:00Z");
const clock = () => NOW;

describe("MaintenanceService.cleanup", () => {
  it("deletes reports past the 90-min TTL and tiles past the prune window", async () => {
    const deleteReportsBefore = vi.fn().mockResolvedValue(12);
    const deleteTilesBefore = vi.fn().mockResolvedValue(3);
    const service = new MaintenanceService(
      { deleteOlderThan: deleteReportsBefore } as unknown as ReportRepository,
      { deleteOlderThan: deleteTilesBefore } as unknown as SeededTileRepository,
      clock,
    );
    const result = await service.cleanup();
    expect(deleteReportsBefore).toHaveBeenCalledWith(
      new Date(NOW.getTime() - 90 * 60_000),
    );
    expect(deleteTilesBefore).toHaveBeenCalledWith(
      new Date(NOW.getTime() - 7 * 86_400_000),
    );
    expect(result).toEqual({ reportsDeleted: 12, tilesDeleted: 3 });
  });
});
