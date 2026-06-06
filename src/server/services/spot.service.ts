import { MIN_SPOT_ZOOM, VIEWPORT_SPOT_LIMIT } from "@/lib/constants";
import { type Bbox, snapBboxToTileGrid, tileKeysForBbox } from "@/lib/geo";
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
