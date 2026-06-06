import { and, count, desc, eq, gt, gte, inArray, lt } from "drizzle-orm";
import { REPORT_TTL_MIN } from "@/lib/constants";
import type { Database } from "@/server/db";
import { type NewReport, type Report, reports } from "@/server/db/schema";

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

  async insert(row: NewReport): Promise<Report> {
    const rows = await this.db.insert(reports).values(row).returning();
    // biome-ignore lint/style/noNonNullAssertion: insert returning always yields one row
    return rows[0]!;
  }

  /** Most recent reports for a spot regardless of TTL (history view). */
  findRecentForSpot(spotId: string, limit: number): Promise<Report[]> {
    return this.db
      .select()
      .from(reports)
      .where(eq(reports.spotId, spotId))
      .orderBy(desc(reports.createdAt))
      .limit(limit);
  }

  /** Latest report a device left at a spot (duplicate suppression). */
  async findLatestForDeviceAtSpot(
    deviceId: string,
    spotId: string,
  ): Promise<Report | undefined> {
    const rows = await this.db
      .select()
      .from(reports)
      .where(and(eq(reports.deviceId, deviceId), eq(reports.spotId, spotId)))
      .orderBy(desc(reports.createdAt))
      .limit(1);
    return rows[0];
  }

  async countForSpotSince(spotId: string, since: Date): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(reports)
      .where(and(eq(reports.spotId, spotId), gte(reports.createdAt, since)));
    return rows[0]?.value ?? 0;
  }

  async countForIpSince(ipHash: string, since: Date): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(reports)
      .where(and(eq(reports.ipHash, ipHash), gte(reports.createdAt, since)));
    return rows[0]?.value ?? 0;
  }

  /** Deletes reports created before the cutoff. Returns deleted count. */
  async deleteOlderThan(cutoff: Date): Promise<number> {
    const rows = await this.db
      .delete(reports)
      .where(lt(reports.createdAt, cutoff))
      .returning({ id: reports.id });
    return rows.length;
  }
}
