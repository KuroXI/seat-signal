"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { useIsDesktop } from "@/hooks/useIsDesktop";
import { trpc } from "@/trpc/client";
import { SegmentedControl } from "./SegmentedControl";

type Amenity = "cafe" | "library" | "coworking" | "other";

export function AddSpotSheet({
  center,
  onClose,
}: {
  center: { lat: number; lon: number };
  onClose: () => void;
}) {
  const isDesktop = useIsDesktop();
  const [name, setName] = useState("");
  const [amenity, setAmenity] = useState<Amenity>("cafe");
  const utils = trpc.useUtils();
  const mutation = trpc.spots.add.useMutation({
    onSuccess: () => {
      toast.success("Spot added — thanks!");
      void utils.spots.getInViewport.invalidate();
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const onOpenChange = (open: boolean) => {
    if (!open) onClose();
  };

  const title = "Add a study spot";
  const description = "Placed at the current map center — pan first if needed.";

  const body = (
    <div className="space-y-4">
      <Input
        type="text"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Spot name"
        maxLength={80}
        className="h-auto bg-cafe-bg px-3 py-2"
      />
      <SegmentedControl<Amenity>
        label="Type"
        value={amenity}
        onChange={setAmenity}
        options={[
          { value: "cafe", label: "Café" },
          { value: "library", label: "Library" },
          { value: "coworking", label: "Cowork" },
          { value: "other", label: "Other" },
        ]}
      />
      <Button
        type="button"
        disabled={name.trim().length < 2 || mutation.isPending}
        onClick={() =>
          mutation.mutate({
            name: name.trim(),
            amenity,
            lat: center.lat,
            lon: center.lon,
          })
        }
        className="h-auto w-full rounded-xl py-3 font-bold"
      >
        Add spot
      </Button>
    </div>
  );

  if (isDesktop) {
    return (
      <Dialog open onOpenChange={onOpenChange}>
        <DialogContent
          data-testid="add-spot-sheet"
          className="z-[1200] space-y-2 border-cafe-border bg-cafe-surface text-cafe-ink"
        >
          <DialogHeader>
            <DialogTitle className="font-bold text-cafe-ink">
              {title}
            </DialogTitle>
            <DialogDescription className="text-cafe-muted text-xs">
              {description}
            </DialogDescription>
          </DialogHeader>
          {body}
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open onOpenChange={onOpenChange}>
      <DrawerContent
        data-testid="add-spot-sheet"
        className="z-[1200] border-cafe-border bg-cafe-surface text-cafe-ink"
      >
        <div className="mx-auto w-full max-w-md p-5">
          <DrawerHeader className="p-0 text-left">
            <DrawerTitle className="font-bold text-cafe-ink">
              {title}
            </DrawerTitle>
            <DrawerDescription className="text-cafe-muted text-xs">
              {description}
            </DrawerDescription>
          </DrawerHeader>
          <div className="mt-4">{body}</div>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
