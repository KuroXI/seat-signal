"use client";

import { CheckInForm } from "@/components/checkin/CheckInForm";
import { ReportHistory } from "@/components/detail/ReportHistory";
import { ShareButton } from "@/components/detail/ShareButton";
import { FreshnessDot } from "@/components/spots/FreshnessDot";
import { StatusPill } from "@/components/spots/StatusPill";
import { trpc } from "@/trpc/client";

export function SpotPanelDetail({
  spotId,
  onBack,
  onToast,
}: {
  spotId: string;
  onBack: () => void;
  onToast: (message: string, tone: "success" | "error") => void;
}) {
  const { data: spot, isLoading } = trpc.spots.getById.useQuery(
    { id: spotId },
    { refetchInterval: 60_000 },
  );

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/spot/${spotId}`
      : `/spot/${spotId}`;

  return (
    <div data-testid="panel-detail" className="space-y-5 p-4">
      <button
        type="button"
        data-testid="panel-back"
        onClick={onBack}
        className="text-cafe-muted text-sm"
      >
        ← All spots
      </button>

      {isLoading || !spot ? (
        <div className="space-y-3">
          <div className="h-6 w-2/3 animate-pulse rounded bg-cafe-chip" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-cafe-chip" />
          <div className="h-4 w-1/3 animate-pulse rounded bg-cafe-chip" />
        </div>
      ) : (
        <>
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="font-bold text-cafe-ink text-xl">{spot.name}</h1>
                <p className="text-cafe-muted text-sm capitalize">
                  {spot.amenity}
                  {spot.address ? ` · ${spot.address}` : ""}
                </p>
              </div>
              <ShareButton title={spot.name} url={shareUrl} />
            </div>
            <StatusPill status={spot.status} />
            {spot.status ? (
              <FreshnessDot
                lastReportAt={spot.status.lastReportAt}
                reportCount={spot.status.reportCount}
              />
            ) : null}
          </div>

          <section>
            <h2 className="mb-2 font-semibold text-cafe-muted text-sm uppercase tracking-wide">
              Check in
            </h2>
            <CheckInForm spot={spot} onDone={onToast} />
          </section>

          <section>
            <h2 className="mb-2 font-semibold text-cafe-muted text-sm uppercase tracking-wide">
              Recent reports
            </h2>
            <ReportHistory spotId={spotId} />
          </section>
        </>
      )}
    </div>
  );
}
