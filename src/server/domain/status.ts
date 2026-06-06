import { STATUS_HALF_LIFE_MIN } from "@/lib/constants";
import type { Report } from "@/server/db/schema";

export type Confidence = "low" | "medium" | "high";

export type AggregatedStatus = {
  seats: Report["seats"];
  noise: Report["noise"];
  outlets: Report["outlets"];
  reportCount: number;
  lastReportAt: Date;
  confidence: Confidence;
};

// Ordered least→most conservative; ties resolve toward the END of each list
// so the displayed status never over-promises.
const CONSERVATIVE_ORDER = {
  seats: ["empty", "half", "full"],
  noise: ["quiet", "moderate", "loud"],
  outlets: ["yes", "no"],
} as const;

type Dimension = keyof typeof CONSERVATIVE_ORDER;

const EPSILON = 1e-9;

function weight(report: Report, now: Date): number {
  const ageMin = Math.max(
    0,
    (now.getTime() - report.createdAt.getTime()) / 60_000,
  );
  return 0.5 ** (ageMin / STATUS_HALF_LIFE_MIN);
}

function pickValue<D extends Dimension>(
  dim: D,
  reports: Report[],
  now: Date,
): Report[D] {
  const totals = new Map<string, number>();
  for (const r of reports) {
    const v = r[dim] as string;
    totals.set(v, (totals.get(v) ?? 0) + weight(r, now));
  }
  const max = Math.max(...totals.values());
  const tied = [...totals.entries()]
    .filter(([, w]) => max - w < EPSILON)
    .map(([v]) => v);
  if (tied.length === 1) return tied[0] as Report[D];

  // Tie-break 1: value of the single most-recent report, if it is one of the tied values
  // and is strictly newer than every report carrying the other tied values.
  const newest = [...reports].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  )[0];
  const newestValue = newest[dim] as string;
  if (tied.includes(newestValue)) {
    // `newest` holds the global max createdAt, so `rival.createdAt >= newest.createdAt`
    // can only mean exact equality — a same-instant report disagreeing with newestValue.
    const rival = reports.find(
      (r) =>
        (r[dim] as string) !== newestValue &&
        tied.includes(r[dim] as string) &&
        r.createdAt.getTime() >= newest.createdAt.getTime(),
    );
    if (!rival) return newestValue as Report[D];
  }

  // Tie-break 2: most conservative.
  const order = CONSERVATIVE_ORDER[dim] as readonly string[];
  return tied.sort(
    (a, b) => order.indexOf(b) - order.indexOf(a),
  )[0] as Report[D];
}

export function computeStatus(
  freshReports: Report[],
  now: Date,
): AggregatedStatus | null {
  if (freshReports.length === 0) return null;
  const lastReportAt = freshReports.reduce(
    (latest, r) =>
      r.createdAt.getTime() > latest.getTime() ? r.createdAt : latest,
    freshReports[0].createdAt,
  );
  const n = freshReports.length;
  return {
    seats: pickValue("seats", freshReports, now),
    noise: pickValue("noise", freshReports, now),
    outlets: pickValue("outlets", freshReports, now),
    reportCount: n,
    lastReportAt,
    confidence: n >= 4 ? "high" : n >= 2 ? "medium" : "low",
  };
}
