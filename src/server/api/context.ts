import { createHash } from "node:crypto";
import { env } from "@/env";
import { db } from "@/server/db";
import { OverpassClient } from "@/server/gateways/overpass.client";
import { ReportRepository } from "@/server/repositories/report.repository";
import { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import { SpotRepository } from "@/server/repositories/spot.repository";
import { ReportService } from "@/server/services/report.service";
import { SpotService } from "@/server/services/spot.service";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

// Composition root: the whole object graph is wired here, per request.
// The db handle is the only module-level singleton.
export function buildServices() {
  const spotRepo = new SpotRepository(db);
  const reportRepo = new ReportRepository(db);
  const tileRepo = new SeededTileRepository(db);
  const overpass = new OverpassClient(env.OVERPASS_ENDPOINT);
  const reportService = new ReportService(reportRepo, spotRepo);
  return {
    spots: new SpotService(spotRepo, reportRepo, tileRepo, overpass),
    reports: reportService,
  };
}

export async function createTRPCContext(opts: { headers: Headers }) {
  const ip =
    opts.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return {
    db,
    ipHash: sha256(ip + env.IP_HASH_SALT),
    deviceId: opts.headers.get("x-device-id"),
    services: buildServices(),
  };
}

export type Context = Awaited<ReturnType<typeof createTRPCContext>>;
