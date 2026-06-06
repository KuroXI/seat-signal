import { and, gte, inArray, lt, sql } from "drizzle-orm";
import { SEED_TILE_TTL_HOURS } from "@/lib/constants";
import type { Database } from "@/server/db";
import { seededTiles } from "@/server/db/schema";

export class SeededTileRepository {
  constructor(private readonly db: Database) {}

  /** Subset of `tileKeys` seeded within the TTL window. */
  async findFreshKeys(tileKeys: string[], now: Date): Promise<string[]> {
    if (tileKeys.length === 0) return [];
    const cutoff = new Date(now.getTime() - SEED_TILE_TTL_HOURS * 3_600_000);
    const rows = await this.db
      .select({ tileKey: seededTiles.tileKey })
      .from(seededTiles)
      .where(
        and(
          inArray(seededTiles.tileKey, tileKeys),
          gte(seededTiles.seededAt, cutoff),
        ),
      );
    return rows.map((r) => r.tileKey);
  }

  /** Records tiles as freshly seeded (insert or refresh seededAt). */
  async markSeeded(tileKeys: string[], now: Date): Promise<void> {
    if (tileKeys.length === 0) return;
    await this.db
      .insert(seededTiles)
      .values(tileKeys.map((tileKey) => ({ tileKey, seededAt: now })))
      .onConflictDoUpdate({
        target: seededTiles.tileKey,
        set: { seededAt: sql`excluded.seeded_at` },
      });
  }

  /** Deletes tile-cache rows seeded before the cutoff. Returns deleted count. */
  async deleteOlderThan(cutoff: Date): Promise<number> {
    const rows = await this.db
      .delete(seededTiles)
      .where(lt(seededTiles.seededAt, cutoff))
      .returning({ id: seededTiles.id });
    return rows.length;
  }
}
