import { and, count, eq, gte, lte } from "drizzle-orm";
import type { Bbox } from "@/lib/geo";
// import type only — the value module is server-only-guarded and would crash Vitest.
import type { Database } from "@/server/db";
import { type NewSpot, type Spot, spots } from "@/server/db/schema";

export class SpotRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<Spot | undefined> {
    const rows = await this.db
      .select()
      .from(spots)
      .where(eq(spots.id, id))
      .limit(1);
    return rows[0];
  }

  findWithinBounds(bbox: Bbox, limit: number): Promise<Spot[]> {
    return this.db
      .select()
      .from(spots)
      .where(
        and(
          gte(spots.lat, bbox.south),
          lte(spots.lat, bbox.north),
          gte(spots.lon, bbox.west),
          lte(spots.lon, bbox.east),
        ),
      )
      .limit(limit);
  }

  /** Inserts OSM-sourced rows, skipping (osmType, osmId) duplicates. Returns inserted count. */
  async upsertManyByOsmId(rows: NewSpot[]): Promise<number> {
    if (rows.length === 0) return 0;
    const inserted = await this.db
      .insert(spots)
      .values(rows)
      .onConflictDoNothing({ target: [spots.osmType, spots.osmId] })
      .returning({ id: spots.id });
    return inserted.length;
  }

  async insertOne(row: NewSpot): Promise<Spot> {
    const rows = await this.db.insert(spots).values(row).returning();
    // biome-ignore lint/style/noNonNullAssertion: insert returning always yields one row
    return rows[0]!;
  }

  async countUserSpotsForIpSince(ipHash: string, since: Date): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(spots)
      .where(and(eq(spots.createdIpHash, ipHash), gte(spots.createdAt, since)));
    return rows[0]?.value ?? 0;
  }
}
