"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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

  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-cafe-ink/30 lg:items-center">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0"
        onClick={onClose}
      />
      <div
        data-testid="add-spot-sheet"
        className="relative w-full max-w-md space-y-4 rounded-t-2xl border border-cafe-border bg-cafe-surface p-5 lg:rounded-2xl"
      >
        <p className="font-bold text-cafe-ink">Add a study spot</p>
        <p className="text-cafe-muted text-xs">
          Placed at the current map center — pan first if needed.
        </p>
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
    </div>
  );
}
