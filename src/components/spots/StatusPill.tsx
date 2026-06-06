import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";

const SEAT_LABEL = {
  empty: "○ Empty",
  half: "◐ Half full",
  full: "● Full",
} as const;
const SEAT_CLASS = {
  empty: "bg-cafe-sage/15 text-cafe-sage",
  half: "bg-cafe-amber/15 text-cafe-amber",
  full: "bg-cafe-terracotta/15 text-cafe-terracotta",
} as const;
const NOISE_LABEL = {
  quiet: "Quiet",
  moderate: "Moderate",
  loud: "Loud",
} as const;

export function StatusPill({
  status,
}: {
  status: SpotWithStatusDTO["status"];
}) {
  if (!status) {
    return (
      <span className="rounded-full bg-cafe-chip px-2 py-0.5 text-cafe-faint text-xs">
        No recent reports
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-1.5 text-xs">
      <span
        className={`rounded-full px-2 py-0.5 font-medium ${SEAT_CLASS[status.seats]}`}
      >
        {SEAT_LABEL[status.seats]}
      </span>
      <span className="rounded-full bg-cafe-chip px-2 py-0.5 text-cafe-muted">
        {NOISE_LABEL[status.noise]}
      </span>
      <span className="rounded-full bg-cafe-chip px-2 py-0.5 text-cafe-muted">
        {status.outlets === "yes" ? "⚡ Outlets" : "No outlets"}
      </span>
    </span>
  );
}
