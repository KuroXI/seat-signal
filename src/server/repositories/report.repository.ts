import { and, gt, inArray } from "drizzle-orm";
import { REPORT_TTL_MIN } from "@/lib/constants";
import type { Database } from "@/server/db";
import { type Report, reports } from "@/server/db/schema";

export class ReportRepository {
  constructor(private readonly db: Database) {}

  /** Non-expired reports (within REPORT_TTL_MIN of `now`) for the given spots. */
  findActiveForSpots(spotIds: string[], now: Date): Promise<Report[]> {
    if (spotIds.length === 0) return Promise.resolve([]);
    const cutoff = new Date(now.getTime() - REPORT_TTL_MIN * 60_000);
    return this.db
      .select()
      .from(reports)
      .where(
        and(inArray(reports.spotId, spotIds), gt(reports.createdAt, cutoff)),
      );
  }
}
