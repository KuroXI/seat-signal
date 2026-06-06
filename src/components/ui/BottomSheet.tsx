"use client";

import { useState } from "react";
import { Drawer as DrawerPrimitive } from "vaul";

// Persistent, non-modal, non-dismissible bottom sheet built on vaul. It is
// always open, never blocks the map (no overlay), and snaps between a
// collapsed (0.42) and expanded (0.88) height. The visible drag handle also
// toggles the snap point on click (the e2e expand-list helper relies on it).
const SNAP_POINTS = [0.42, 0.88] as const;

export function BottomSheet({ children }: { children: React.ReactNode }) {
  const [snap, setSnap] = useState<number | string | null>(SNAP_POINTS[0]);
  const expanded = snap === SNAP_POINTS[1];

  return (
    <div className="lg:hidden">
      <DrawerPrimitive.Root
        open
        modal={false}
        dismissible={false}
        snapPoints={[...SNAP_POINTS]}
        activeSnapPoint={snap}
        setActiveSnapPoint={setSnap}
      >
        <DrawerPrimitive.Portal>
          <DrawerPrimitive.Content
            data-testid="bottom-sheet"
            className="fixed inset-x-0 bottom-0 z-[1000] flex h-full max-h-[97%] flex-col rounded-t-2xl border-cafe-border border-t bg-cafe-surface text-cafe-ink shadow-[0_-4px_16px_rgba(120,80,40,0.12)] outline-none"
          >
            {/* Required for a11y; visually hidden. */}
            <DrawerPrimitive.Title className="sr-only">
              Nearby spots
            </DrawerPrimitive.Title>
            <DrawerPrimitive.Description className="sr-only">
              List of study spots near your current map view.
            </DrawerPrimitive.Description>
            <button
              type="button"
              aria-label={expanded ? "Collapse list" : "Expand list"}
              className="flex w-full cursor-grab touch-none justify-center py-3"
              onClick={() =>
                setSnap(expanded ? SNAP_POINTS[0] : SNAP_POINTS[1])
              }
            >
              <span className="h-1.5 w-10 rounded-full bg-cafe-border" />
            </button>
            <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
          </DrawerPrimitive.Content>
        </DrawerPrimitive.Portal>
      </DrawerPrimitive.Root>
    </div>
  );
}
