"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckInSheet } from "@/components/checkin/CheckInSheet";
import { FreshnessDot } from "@/components/spots/FreshnessDot";
import { StatusPill } from "@/components/spots/StatusPill";
import { Toast } from "@/components/ui/Toast";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { trpc } from "@/trpc/client";
import { ReportHistory } from "./ReportHistory";
import { ShareButton } from "./ShareButton";

export function SpotDetailClient({
  initialSpot,
}: {
  initialSpot: SpotWithStatusDTO;
}) {
  const { data } = trpc.spots.getById.useQuery(
    { id: initialSpot.id },
    { refetchInterval: 60_000 },
  );
  const spot = data ?? initialSpot;
  const [checkingIn, setCheckingIn] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    tone: "success" | "error";
  } | null>(null);

  return (
    <main className="mx-auto min-h-dvh max-w-2xl space-y-5 p-5">
      <Link href="/" className="text-cafe-muted text-sm">
        ← Back to map
      </Link>
      <div className="space-y-3 rounded-2xl border border-cafe-border bg-cafe-surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-bold text-cafe-ink text-2xl">{spot.name}</h1>
            <p className="text-cafe-muted text-sm capitalize">
              {spot.amenity}
              {spot.address ? ` · ${spot.address}` : ""}
            </p>
          </div>
          <ShareButton title={spot.name} />
        </div>
        <StatusPill status={spot.status} />
        {spot.status ? (
          <FreshnessDot
            lastReportAt={spot.status.lastReportAt}
            reportCount={spot.status.reportCount}
          />
        ) : null}
        <button
          type="button"
          data-testid="open-checkin"
          onClick={() => setCheckingIn(true)}
          className="w-full rounded-xl bg-cafe-primary py-3 font-bold text-cafe-surface"
        >
          Check in here
        </button>
      </div>
      <section>
        <h2 className="mb-2 font-semibold text-cafe-muted text-sm uppercase tracking-wide">
          Recent reports
        </h2>
        <ReportHistory spotId={spot.id} />
      </section>
      {checkingIn ? (
        <CheckInSheet
          spot={spot}
          onClose={() => setCheckingIn(false)}
          onResult={(message, tone) => setToast({ message, tone })}
        />
      ) : null}
      {toast ? (
        <Toast
          message={toast.message}
          tone={toast.tone}
          onDismiss={() => setToast(null)}
        />
      ) : null}
    </main>
  );
}
