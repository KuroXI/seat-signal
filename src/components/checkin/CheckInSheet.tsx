"use client";

import Link from "next/link";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { CheckInForm } from "./CheckInForm";

export function CheckInSheet({
  spot,
  onClose,
  onResult,
  detailsHref,
}: {
  spot: SpotWithStatusDTO;
  onClose: () => void;
  onResult: (message: string, tone: "success" | "error") => void;
  detailsHref?: string;
}) {
  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-cafe-ink/30 lg:items-center">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0"
        onClick={onClose}
      />
      <div
        data-testid="checkin-sheet"
        className="relative w-full max-w-md space-y-4 rounded-t-2xl border border-cafe-border bg-cafe-surface p-5 lg:rounded-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold text-cafe-ink">{spot.name}</p>
          {detailsHref ? (
            <Link
              href={detailsHref}
              data-testid="checkin-details-link"
              className="shrink-0 text-cafe-primary text-sm font-semibold"
            >
              Details →
            </Link>
          ) : null}
        </div>
        <CheckInForm spot={spot} onDone={onResult} onSubmitted={onClose} />
      </div>
    </div>
  );
}
