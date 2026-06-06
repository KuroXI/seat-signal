import { ImageResponse } from "next/og";
import { serverCaller } from "@/trpc/server";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OgImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const caller = await serverCaller();
  const spot = await caller.spots.getById({ id }).catch(() => null);
  const name = spot?.name ?? "SeatSignal";
  const status = spot?.status
    ? `${spot.status.seats === "empty" ? "○ Seats free" : spot.status.seats === "half" ? "◐ Half full" : "● Full"} · ${spot.status.noise} · ${spot.status.outlets === "yes" ? "⚡ outlets" : "no outlets"}`
    : "No recent reports";
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 80,
        backgroundColor: "#faf6f0",
        color: "#3d2c1e",
        fontSize: 56,
      }}
    >
      <div style={{ fontSize: 32, color: "#8c5a3a", fontWeight: 700 }}>
        ☕ SeatSignal
      </div>
      <div style={{ fontWeight: 700, marginTop: 24 }}>{name}</div>
      <div style={{ fontSize: 40, color: "#a08c72", marginTop: 16 }}>
        {status}
      </div>
    </div>,
    size,
  );
}
