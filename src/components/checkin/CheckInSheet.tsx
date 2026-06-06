"use client";

import { useQueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { useState } from "react";
import { isOnCooldown, markCheckedIn } from "@/hooks/useCheckinCooldown";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { useViewportStore } from "@/stores/viewport.store";
import { trpc } from "@/trpc/client";
import { SegmentedControl } from "./SegmentedControl";

type Seats = "empty" | "half" | "full";
type Noise = "quiet" | "moderate" | "loud";
type Outlets = "yes" | "no";

export function CheckInSheet({
  spot,
  onClose,
  onResult,
}: {
  spot: SpotWithStatusDTO;
  onClose: () => void;
  onResult: (message: string, tone: "success" | "error") => void;
}) {
  // Pre-select the current aggregated status; fallback half/moderate/yes (spec).
  const [seats, setSeats] = useState<Seats>(spot.status?.seats ?? "half");
  const [noise, setNoise] = useState<Noise>(spot.status?.noise ?? "moderate");
  const [outlets, setOutlets] = useState<Outlets>(
    spot.status?.outlets ?? "yes",
  );

  const userCoords = useViewportStore((s) => s.userCoords);

  const queryClient = useQueryClient();
  const utils = trpc.useUtils();
  const viewportKey = getQueryKey(trpc.spots.getInViewport);

  const mutation = trpc.checkin.submit.useMutation({
    onMutate: () => {
      // Optimistic: patch this spot's status in EVERY cached viewport query
      // (keys are snapped bboxes — predicate matching, per Plan 3 final review).
      const optimistic = {
        seats,
        noise,
        outlets,
        reportCount: (spot.status?.reportCount ?? 0) + 1,
        lastReportAt: new Date(),
        confidence: spot.status?.confidence ?? ("low" as const),
      };
      const previous = queryClient.getQueriesData<SpotWithStatusDTO[]>({
        queryKey: viewportKey,
      });
      queryClient.setQueriesData<SpotWithStatusDTO[]>(
        { queryKey: viewportKey },
        (old) =>
          old?.map((s) =>
            s.id === spot.id ? { ...s, status: optimistic } : s,
          ),
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      for (const [k, data] of context?.previous ?? [])
        queryClient.setQueryData(k, data);
      onResult(error.message, "error");
    },
    onSuccess: (result) => {
      markCheckedIn(spot.id);
      onResult(
        result.suppressed ? "Already noted — thanks!" : "Checked in — thanks!",
        "success",
      );
    },
    onSettled: () => {
      void utils.spots.getInViewport.invalidate();
      void utils.spots.getById.invalidate({ id: spot.id });
      void utils.reports.getHistory.invalidate({ spotId: spot.id });
    },
  });

  const submit = () => {
    if (isOnCooldown(spot.id)) {
      onResult(
        "You just checked in here — try again in a couple of minutes",
        "error",
      );
      return;
    }
    mutation.mutate({
      spotId: spot.id,
      seats,
      noise,
      outlets,
      ...(userCoords
        ? { reporterLat: userCoords.lat, reporterLon: userCoords.lon }
        : {}),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-cafe-ink/30 lg:items-center">
      <button
        type="button"
        aria-label="Close"
        className="absolute inset-0"
        onClick={onClose}
      />
      <div
        data-testid="checkin-sheet"
        className="relative w-full max-w-md space-y-4 rounded-t-2xl border border-cafe-border bg-cafe-surface p-5 lg:rounded-2xl"
      >
        <p className="font-bold text-cafe-ink">{spot.name}</p>
        <SegmentedControl<Seats>
          label="Seats"
          value={seats}
          onChange={setSeats}
          options={[
            { value: "empty", label: "Empty" },
            { value: "half", label: "Half" },
            { value: "full", label: "Full" },
          ]}
        />
        <SegmentedControl<Noise>
          label="Noise"
          value={noise}
          onChange={setNoise}
          options={[
            { value: "quiet", label: "Quiet" },
            { value: "moderate", label: "Moderate" },
            { value: "loud", label: "Loud" },
          ]}
        />
        <SegmentedControl<Outlets>
          label="Outlets"
          value={outlets}
          onChange={setOutlets}
          options={[
            { value: "yes", label: "⚡ Yes" },
            { value: "no", label: "No" },
          ]}
        />
        <button
          type="button"
          data-testid="checkin-submit"
          onClick={submit}
          className="w-full rounded-xl bg-cafe-primary py-3 font-bold text-cafe-surface"
        >
          Submit
        </button>
      </div>
    </div>
  );
}
