"use client";

import Link from "next/link";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { CheckInForm } from "./CheckInForm";

export function CheckInSheet({
  spot,
  onClose,
  detailsHref,
}: {
  spot: SpotWithStatusDTO;
  onClose: () => void;
  detailsHref?: string;
}) {
  return (
    <Drawer
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DrawerContent
        data-testid="checkin-sheet"
        className="z-[1200] border-cafe-border bg-cafe-surface text-cafe-ink"
      >
        <div className="mx-auto w-full max-w-md space-y-4 p-5">
          <DrawerHeader className="flex flex-row items-center justify-between gap-2 p-0 text-left">
            <div>
              <DrawerTitle className="font-bold text-cafe-ink">
                {spot.name}
              </DrawerTitle>
              <DrawerDescription className="sr-only">
                Report current seats, noise, and outlets.
              </DrawerDescription>
            </div>
            {detailsHref ? (
              <Link
                href={detailsHref}
                data-testid="checkin-details-link"
                className="shrink-0 text-cafe-primary text-sm font-semibold"
              >
                Details →
              </Link>
            ) : null}
          </DrawerHeader>
          <CheckInForm spot={spot} onSubmitted={onClose} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
