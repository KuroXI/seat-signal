import { TRPCError } from "@trpc/server";
import {
  CHECKIN_COOLDOWN_MIN,
  MAX_REPORTS_PER_SPOT_PER_HOUR,
  PROXIMITY_LIMIT_M,
} from "@/lib/constants";
import { haversineMeters } from "@/lib/geo";
import type { Report } from "@/server/db/schema";
import { type ReportDTO, toReportDTO } from "@/server/domain/report.dto";
import { type AggregatedStatus, computeStatus } from "@/server/domain/status";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SpotRepository } from "@/server/repositories/spot.repository";

export type CheckInInput = {
  spotId: string;
  seats: Report["seats"];
  noise: Report["noise"];
  outlets: Report["outlets"];
  reporterLat?: number;
  reporterLon?: number;
};
export type Actor = { deviceId: string | null; ipHash: string };
export type SubmitResult = {
  status: AggregatedStatus | null;
  suppressed: boolean;
};

const HISTORY_LIMIT = 50;

export class ReportService {
  constructor(
    private readonly reportRepo: ReportRepository,
    private readonly spotRepo: SpotRepository,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async submit(input: CheckInInput, actor: Actor): Promise<SubmitResult> {
    const now = this.clock();
    const spot = await this.spotRepo.findById(input.spotId);
    if (!spot)
      throw new TRPCError({ code: "NOT_FOUND", message: "Spot not found" });

    // Soft proximity: reject only when coords are present and clearly far away.
    if (input.reporterLat !== undefined && input.reporterLon !== undefined) {
      const distance = haversineMeters(
        input.reporterLat,
        input.reporterLon,
        spot.lat,
        spot.lon,
      );
      if (distance > PROXIMITY_LIMIT_M) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "You seem too far from this spot to report on it",
        });
      }
    }

    // Per-device-per-spot cooldown with exact-duplicate suppression.
    if (actor.deviceId) {
      const latest = await this.reportRepo.findLatestForDeviceAtSpot(
        actor.deviceId,
        input.spotId,
      );
      if (latest) {
        const ageMin = (now.getTime() - latest.createdAt.getTime()) / 60_000;
        if (ageMin < CHECKIN_COOLDOWN_MIN) {
          const identical =
            latest.seats === input.seats &&
            latest.noise === input.noise &&
            latest.outlets === input.outlets;
          if (identical)
            return {
              status: await this.currentStatus(input.spotId, now),
              suppressed: true,
            };
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: `You just checked in here — try again in ${CHECKIN_COOLDOWN_MIN} minutes`,
          });
        }
      }
    }

    // Per-spot hourly cap (report rows are the ledger).
    const hourAgo = new Date(now.getTime() - 3_600_000);
    if (
      (await this.reportRepo.countForSpotSince(input.spotId, hourAgo)) >=
      MAX_REPORTS_PER_SPOT_PER_HOUR
    ) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "This spot has plenty of recent reports",
      });
    }

    await this.reportRepo.insert({
      spotId: input.spotId,
      seats: input.seats,
      noise: input.noise,
      outlets: input.outlets,
      deviceId: actor.deviceId,
      ipHash: actor.ipHash,
      reporterLat: input.reporterLat ?? null,
      reporterLon: input.reporterLon ?? null,
      createdAt: now,
    });
    return {
      status: await this.currentStatus(input.spotId, now),
      suppressed: false,
    };
  }

  async getHistory(spotId: string): Promise<ReportDTO[]> {
    const now = this.clock();
    const rows = await this.reportRepo.findRecentForSpot(spotId, HISTORY_LIMIT);
    return rows.map((r) => toReportDTO(r, now));
  }

  /** Global per-IP ledger count — used by the rateLimitedProcedure middleware. */
  countIpReportsSince(ipHash: string, since: Date): Promise<number> {
    return this.reportRepo.countForIpSince(ipHash, since);
  }

  private async currentStatus(
    spotId: string,
    now: Date,
  ): Promise<AggregatedStatus | null> {
    const fresh = await this.reportRepo.findActiveForSpots([spotId], now);
    return computeStatus(fresh, now);
  }
}
