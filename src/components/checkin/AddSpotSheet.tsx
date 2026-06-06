"use client";

import { useState } from "react";
import { trpc } from "@/trpc/client";
import { SegmentedControl } from "./SegmentedControl";

type Amenity = "cafe" | "library" | "coworking" | "other";

export function AddSpotSheet({
  center,
  onClose,
  onResult,
}: {
  center: { lat: number; lon: number };
  onClose: () => void;
  onResult: (message: string, tone: "success" | "error") => void;
}) {
  const [name, setName] = useState("");
  const [amenity, setAmenity] = useState<Amenity>("cafe");
  const utils = trpc.useUtils();
  const mutation = trpc.spots.add.useMutation({
    onSuccess: () => {
      onResult("Spot added — thanks!", "success");
      void utils.spots.getInViewport.invalidate();
      onClose();
    },
    onError: (error) => onResult(error.message, "error"),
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
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Spot name"
          maxLength={80}
          className="w-full rounded-lg border border-cafe-border bg-cafe-bg px-3 py-2 text-cafe-ink text-sm outline-none focus:border-cafe-primary"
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
        <button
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
          className="w-full rounded-xl bg-cafe-primary py-3 font-bold text-cafe-surface disabled:opacity-50"
        >
          Add spot
        </button>
      </div>
    </div>
  );
}
