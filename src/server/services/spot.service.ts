import { TRPCError } from "@trpc/server";
import {
  MAX_USER_SPOTS_PER_IP_PER_HOUR,
  MIN_SPOT_ZOOM,
  SPOT_DEDUPE_RADIUS_M,
  VIEWPORT_SPOT_LIMIT,
} from "@/lib/constants";
import {
  type Bbox,
  haversineMeters,
  snapBboxToTileGrid,
  tileKeysForBbox,
} from "@/lib/geo";
import type { NewSpot, Report } from "@/server/db/schema";
import { type SpotWithStatusDTO, toSpotDTO } from "@/server/domain/spot.dto";
import { computeStatus } from "@/server/domain/status";
import type { OverpassClient } from "@/server/gateways/overpass.client";
import type { OverpassPlace } from "@/server/gateways/overpass.parse";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import type { SpotRepository } from "@/server/repositories/spot.repository";

export type Viewport = Bbox & { zoom: number };
export type SeedResult = { seeded: number; cached: boolean };

function toNewSpot(place: OverpassPlace): NewSpot {
  return {
    osmId: place.osmId,
    osmType: place.osmType,
    source: "osm",
    amenity: place.amenity,
    name: place.name,
    lat: place.lat,
    lon: place.lon,
    address: place.address,
  };
}

export class SpotService {
  constructor(
    private readonly spotRepo: SpotRepository,
    private readonly reportRepo: ReportRepository,
    private readonly tileRepo: SeededTileRepository,
    private readonly overpass: OverpassClient,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /** Hot polled path: two queries total, never calls Overpass. */
  async listInBounds(viewport: Viewport): Promise<SpotWithStatusDTO[]> {
    if (viewport.zoom < MIN_SPOT_ZOOM) return [];
    const now = this.clock();
    const rows = await this.spotRepo.findWithinBounds(
      viewport,
      VIEWPORT_SPOT_LIMIT,
    );
    if (rows.length === 0) return [];
    const fresh = await this.reportRepo.findActiveForSpots(
      rows.map((s) => s.id),
      now,
    );
    const bySpot = new Map<string, Report[]>();
    for (const r of fresh) {
      const list = bySpot.get(r.spotId);
      if (list) list.push(r);
      else bySpot.set(r.spotId, [r]);
    }
    return rows.map((s) =>
      toSpotDTO(s, computeStatus(bySpot.get(s.id) ?? [], now)),
    );
  }

  async getById(id: string): Promise<SpotWithStatusDTO | null> {
    const row = await this.spotRepo.findById(id);
    if (!row) return null;
    const now = this.clock();
    const fresh = await this.reportRepo.findActiveForSpots([row.id], now);
    return toSpotDTO(row, computeStatus(fresh, now));
  }

  async addUserSpot(
    input: {
      name: string;
      lat: number;
      lon: number;
      amenity: NewSpot["amenity"];
    },
    ipHash: string,
  ): Promise<SpotWithStatusDTO> {
    const now = this.clock();
    const hourAgo = new Date(now.getTime() - 3_600_000);
    if (
      (await this.spotRepo.countUserSpotsForIpSince(ipHash, hourAgo)) >=
      MAX_USER_SPOTS_PER_IP_PER_HOUR
    ) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Spot-adding limit reached — try again later",
      });
    }

    // ~30m dedupe: scan a tiny bbox then verify with haversine.
    // Dedupe scan bbox: lat degrees are ~constant; lon degrees shrink by cos(lat),
    // so compute the lon delta adaptively (2x margin over the 30m radius).
    const latDelta = 0.0006; // ~65m
    const lonDelta =
      (SPOT_DEDUPE_RADIUS_M * 2) /
      (111_320 * Math.max(0.2, Math.cos((input.lat * Math.PI) / 180)));
    const nearby = await this.spotRepo.findWithinBounds(
      {
        south: input.lat - latDelta,
        west: input.lon - lonDelta,
        north: input.lat + latDelta,
        east: input.lon + lonDelta,
      },
      // density cap, not correctness guarantee: >20 spots inside this ~130m box
      // could hide a 30m neighbor — acceptable at MVP density
      20,
    );
    const clash = nearby.find(
      (s) =>
        haversineMeters(s.lat, s.lon, input.lat, input.lon) <=
        SPOT_DEDUPE_RADIUS_M,
    );
    if (clash) {
      throw new TRPCError({
        code: "CONFLICT",
        message: `"${clash.name}" already exists right here`,
      });
    }

    const row = await this.spotRepo.insertOne({
      source: "user",
      amenity: input.amenity,
      name: input.name,
      lat: input.lat,
      lon: input.lon,
      createdIpHash: ipHash,
    });
    return toSpotDTO(row, null);
  }

  /** Explicit client-triggered seeding with a 24h tile cache and graceful degrade. */
  async seedViewport(viewport: Viewport): Promise<SeedResult> {
    if (viewport.zoom < MIN_SPOT_ZOOM) return { seeded: 0, cached: true };
    const now = this.clock();
    const keys = tileKeysForBbox(viewport);
    const freshKeys = new Set(await this.tileRepo.findFreshKeys(keys, now));
    const staleKeys = keys.filter((k) => !freshKeys.has(k));
    if (staleKeys.length === 0) return { seeded: 0, cached: true };

    let places: OverpassPlace[];
    try {
      places = await this.overpass.fetchStudySpots(
        snapBboxToTileGrid(viewport),
      );
    } catch {
      // Overpass down/slow: degrade gracefully — map keeps serving cached spots.
      // Tiles stay stale so the next attempt retries.
      return { seeded: 0, cached: true };
    }
    const seeded = await this.spotRepo.upsertManyByOsmId(places.map(toNewSpot));
    await this.tileRepo.markSeeded(staleKeys, now);
    return { seeded, cached: false };
  }
}
