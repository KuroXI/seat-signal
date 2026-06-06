"use client";

import { useCallback, useState } from "react";
import { AddSpotSheet } from "@/components/checkin/AddSpotSheet";
import { CheckInSheet } from "@/components/checkin/CheckInSheet";
import { MapWrapper } from "@/components/map/MapWrapper";
import { SpotList } from "@/components/spots/SpotList";
import { SpotPanelDetail } from "@/components/spots/SpotPanelDetail";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { Button } from "@/components/ui/button";
import { clientEnv } from "@/env.client";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { useViewportSpots } from "@/hooks/useViewportSpots";
import { useViewportStore } from "@/stores/viewport.store";

export function HomeClient() {
  const { spots, isLoading, isError, seeding, zoomedOut } = useViewportSpots();
  const isDesktop = useIsDesktop();
  const bbox = useViewportStore((s) => s.bbox);
  const userCoords = useViewportStore((s) => s.userCoords);
  const [geoDenied, setGeoDenied] = useState(false);
  const [addingSpot, setAddingSpot] = useState(false);
  const [selectedSpotId, setSelectedSpotId] = useState<string | null>(null);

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

      {/* mobile: draggable bottom sheet (user-validated layout A).
          Rendered only on mobile — the vaul drawer portals to <body> and would
          escape `lg:hidden`, aria-hiding the desktop panel behind it. */}
      {!isDesktop ? <BottomSheet>{list}</BottomSheet> : null}

      {/* mobile: check-in sheet over the map (desktop uses the panel above) */}
      {!isDesktop && selectedSpot ? (
        <CheckInSheet
          spot={selectedSpot}
          detailsHref={`/spot/${selectedSpot.id}`}
          onClose={() => setSelectedSpotId(null)}
        />
      ) : null}

      {/* floating add-spot button */}
      {bbox !== null ? (
        <Button
          type="button"
          variant="outline"
          size="icon"
          data-testid="add-spot-button"
          aria-label="Add a study spot"
          onClick={() => setAddingSpot(true)}
          className="absolute left-3 bottom-[46vh] z-[1000] h-11 w-11 rounded-full border-cafe-border bg-cafe-surface text-cafe-primary text-xl font-bold shadow-md hover:bg-cafe-chip lg:bottom-6"
        >
          +
        </Button>
      ) : null}

      {/* add-spot sheet */}
      {addingSpot ? (
        <AddSpotSheet center={center} onClose={() => setAddingSpot(false)} />
      ) : null}
    </div>
  );
}
