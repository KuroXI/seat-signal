"use client";

import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { CheckInForm } from "./CheckInForm";

export function CheckInSheet({
  spot,
  onClose,
  onResult,
}: {
  spot: SpotWithStatusDTO;
  onClose: () => void;
  onResult: (message: string, tone: "success" | "error") => void;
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
        <p className="font-bold text-cafe-ink">{spot.name}</p>
        <CheckInForm spot={spot} onDone={onResult} onSubmitted={onClose} />
      </div>
    </div>
  );
}
