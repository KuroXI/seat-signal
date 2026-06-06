import { REPORT_TTL_MIN } from "@/lib/constants";
import type { Report } from "@/server/db/schema";

export type ReportDTO = {
  id: number;
  seats: Report["seats"];
  noise: Report["noise"];
  outlets: Report["outlets"];
  createdAt: Date;
  isStale: boolean;
};

// Explicit picks — Report rows carry abuse columns that must never reach clients.
export function toReportDTO(report: Report, now: Date): ReportDTO {
  const ageMin = (now.getTime() - report.createdAt.getTime()) / 60_000;
  return {
    id: report.id,
    seats: report.seats,
    noise: report.noise,
    outlets: report.outlets,
    createdAt: report.createdAt,
    isStale: ageMin >= REPORT_TTL_MIN,
  };
}
