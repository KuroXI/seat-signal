import { REPORT_TTL_MIN, SEED_TILE_PRUNE_DAYS } from "@/lib/constants";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";

export type CleanupResult = { reportsDeleted: number; tilesDeleted: number };

// DB-bloat control only: every read path already filters by TTL, so correctness
// never depends on this running.
export class MaintenanceService {
  constructor(
    private readonly reportRepo: ReportRepository,
    private readonly tileRepo: SeededTileRepository,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async cleanup(): Promise<CleanupResult> {
    const now = this.clock();
    const reportCutoff = new Date(now.getTime() - REPORT_TTL_MIN * 60_000);
    const tileCutoff = new Date(
      now.getTime() - SEED_TILE_PRUNE_DAYS * 86_400_000,
    );
    const [reportsDeleted, tilesDeleted] = await Promise.all([
      this.reportRepo.deleteOlderThan(reportCutoff),
      this.tileRepo.deleteOlderThan(tileCutoff),
    ]);
    return { reportsDeleted, tilesDeleted };
  }
}
