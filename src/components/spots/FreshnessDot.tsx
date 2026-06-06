"use client";

import { freshnessLabel, isStaleDisplay } from "@/lib/freshness";

export function FreshnessDot({
  lastReportAt,
  reportCount,
}: {
  lastReportAt: Date;
  reportCount: number;
}) {
  const now = new Date();
  const stale = isStaleDisplay(lastReportAt, now);
  return (
    <span className="flex items-center gap-1 text-cafe-faint text-xs">
      <span
        className={`inline-block h-1.5 w-1.5 rounded-full ${stale ? "bg-cafe-faint" : "bg-cafe-sage"}`}
      />
      {freshnessLabel(lastReportAt, now)} · {reportCount} report
      {reportCount === 1 ? "" : "s"}
    </span>
  );
}
