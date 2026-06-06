"use client";

import { freshnessLabel } from "@/lib/freshness";
import { trpc } from "@/trpc/client";

const SEAT_LABEL = {
  empty: "○ Empty",
  half: "◐ Half full",
  full: "● Full",
} as const;

export function ReportHistory({ spotId }: { spotId: string }) {
  const { data, isLoading } = trpc.reports.getHistory.useQuery({ spotId });
  if (isLoading) {
    return (
      <p className="px-1 py-4 text-cafe-muted text-sm">Loading history…</p>
    );
  }
  if (!data || data.length === 0) {
    return (
      <p className="px-1 py-4 text-cafe-muted text-sm">
        No reports yet — be the first to check in.
      </p>
    );
  }
  const now = new Date();
  return (
    <ul className="space-y-2" data-testid="report-history">
      {data.map((r) => (
        <li
          key={r.id}
          className={`flex items-center justify-between rounded-lg bg-cafe-bg px-3 py-2 text-sm ${r.isStale ? "opacity-50" : ""}`}
        >
          <span className="text-cafe-ink">
            {SEAT_LABEL[r.seats]} · {r.noise} ·{" "}
            {r.outlets === "yes" ? "⚡" : "no ⚡"}
          </span>
          <span className="text-cafe-faint text-xs">
            {freshnessLabel(r.createdAt, now)}
          </span>
        </li>
      ))}
    </ul>
  );
}
