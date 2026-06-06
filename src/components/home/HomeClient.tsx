"use client";

import { useCallback, useState } from "react";
import { AddSpotSheet } from "@/components/checkin/AddSpotSheet";
import { CheckInSheet } from "@/components/checkin/CheckInSheet";
import { MapWrapper } from "@/components/map/MapWrapper";
import { SpotList } from "@/components/spots/SpotList";
import { SpotPanelDetail } from "@/components/spots/SpotPanelDetail";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Toast } from "@/components/ui/Toast";
import { clientEnv } from "@/env.client";
import { useViewportSpots } from "@/hooks/useViewportSpots";
import { useViewportStore } from "@/stores/viewport.store";

export function HomeClient() {
  const { spots, isLoading, isError, seeding, zoomedOut } = useViewportSpots();
  const bbox = useViewportStore((s) => s.bbox);
  const userCoords = useViewportStore((s) => s.userCoords);
  const [geoDenied, setGeoDenied] = useState(false);
  const [addingSpot, setAddingSpot] = useState(false);
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    tone: "success" | "error";
  } | null>(null);

  // Prefer user coords when available; fall back to viewport center
  const origin =
    userCoords ??
    (bbox
      ? { lat: (bbox.south + bbox.north) / 2, lon: (bbox.west + bbox.east) / 2 }
      : null);

  // Center for add-spot placement: bbox midpoint
  const center = bbox
    ? { lat: (bbox.south + bbox.north) / 2, lon: (bbox.west + bbox.east) / 2 }
    : { lat: 0, lon: 0 };

  const onSelect = useCallback((id: string) => setSelectedSpotId(id), []);

  const selectedSpot = selectedSpotId
    ? (spots.find((s) => s.id === selectedSpotId) ?? null)
    : null;

  const list = (
    <SpotList
      spots={spots}
      isLoading={isLoading}
      isError={isError}
      seeding={seeding}
      zoomedOut={zoomedOut}
      origin={origin}
      onSelect={onSelect}
      onAddSpot={() => setAddingSpot(true)}
    />
  );

  return (
    <div className="relative h-dvh w-full overflow-hidden">
      <div className="absolute inset-0">
        <MapWrapper
          spots={spots}
          onSelectSpot={onSelect}
          onGeolocationDenied={() => setGeoDenied(true)}
        />
      </div>

      {/* floating logo chip */}
      <div className="absolute top-4 left-4 z-[1000] rounded-full border border-cafe-border bg-cafe-surface px-3 py-1.5 font-bold text-cafe-primary text-sm shadow-md">
        ☕ {clientEnv.NEXT_PUBLIC_APP_NAME}
      </div>

      {/* geo-denied dismissible banner */}
      {geoDenied ? (
        <div className="absolute top-16 left-1/2 z-[1000] flex w-[90%] max-w-md -translate-x-1/2 items-center justify-between rounded-lg border border-cafe-border bg-cafe-surface px-3 py-2 text-cafe-muted text-sm shadow-md">
          Location unavailable — browse the map instead
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setGeoDenied(false)}
            className="ml-2 font-bold"
          >
            ✕
          </button>
        </div>
      ) : null}

      {/* desktop: floating panel — list, or drilled-in detail (layout B+) */}
      <div className="absolute top-4 right-4 bottom-4 z-[1000] hidden w-[360px] overflow-y-auto rounded-xl border border-cafe-border bg-cafe-surface/95 shadow-lg backdrop-blur lg:block">
        {selectedSpotId ? (
          <SpotPanelDetail
            spotId={selectedSpotId}
            onBack={() => setSelectedSpotId(null)}
            onToast={(message, tone) => setToast({ message, tone })}
          />
        ) : (
          <>
            <p className="px-4 pt-3 font-semibold text-cafe-muted text-xs uppercase tracking-wide">
              {spots.length} spot{spots.length === 1 ? "" : "s"} nearby
            </p>
            {list}
          </>
        )}
      </div>

      {/* mobile: draggable bottom sheet (user-validated layout A) */}
      <BottomSheet>{list}</BottomSheet>

      {/* mobile: check-in sheet over the map (desktop uses the panel above) */}
      {selectedSpot ? (
        <div className="lg:hidden">
          <CheckInSheet
            spot={selectedSpot}
            detailsHref={`/spot/${selectedSpot.id}`}
            onClose={() => setSelectedSpotId(null)}
            onResult={(message, tone) => setToast({ message, tone })}
          />
        </div>
      ) : null}

      {/* floating add-spot button */}
      {bbox !== null ? (
        <button
          type="button"
          data-testid="add-spot-button"
          aria-label="Add a study spot"
          onClick={() => setAddingSpot(true)}
          className="absolute left-3 bottom-[46vh] z-[1000] flex h-11 w-11 items-center justify-center rounded-full border border-cafe-border bg-cafe-surface text-cafe-primary text-xl font-bold shadow-md lg:bottom-6"
        >
          +
        </button>
      ) : null}

      {/* add-spot sheet */}
      {addingSpot ? (
        <AddSpotSheet
          center={center}
          onClose={() => setAddingSpot(false)}
          onResult={(message, tone) => setToast({ message, tone })}
        />
      ) : null}

      {/* toast */}
      {toast ? (
        <Toast
          message={toast.message}
          tone={toast.tone}
          onDismiss={() => setToast(null)}
        />
      ) : null}
    </div>
  );
}
