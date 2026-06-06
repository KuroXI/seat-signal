import { FRESHNESS_GREY_MIN } from "@/lib/constants";

export function freshnessLabel(lastReportAt: Date, now: Date): string {
  const min = Math.floor((now.getTime() - lastReportAt.getTime()) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  return `${Math.floor(min / 60)} hr ago`;
}

export function isStaleDisplay(lastReportAt: Date, now: Date): boolean {
  const min = (now.getTime() - lastReportAt.getTime()) / 60_000;
  return min >= FRESHNESS_GREY_MIN;
}
