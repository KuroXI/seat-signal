import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SpotDetailClient } from "@/components/detail/SpotDetailClient";
import { serverCaller } from "@/trpc/server";

type Props = { params: Promise<{ id: string }> };

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fetchSpot(id: string) {
  if (!UUID_RE.test(id)) return null;
  const caller = await serverCaller();
  return caller.spots.getById({ id });
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const spot = await fetchSpot(id);
  if (!spot) return { title: "Spot not found — SeatSignal" };
  const status = spot.status
    ? `${spot.status.seats === "empty" ? "Seats free" : spot.status.seats === "half" ? "Half full" : "Full"} · ${spot.status.noise} · ${spot.status.outlets === "yes" ? "outlets ✓" : "no outlets"}`
    : "No recent reports";
  return {
    title: `${spot.name} — SeatSignal`,
    description: `${status}. Live crowdsourced status on SeatSignal.`,
  };
}

export default async function SpotPage({ params }: Props) {
  const { id } = await params;
  const spot = await fetchSpot(id);
  if (!spot) notFound();
  return <SpotDetailClient initialSpot={spot} />;
}
