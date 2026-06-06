import { neon } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import { ReportRepository } from "@/server/repositories/report.repository";
import { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import { SpotRepository } from "@/server/repositories/spot.repository";

// Gated: set DATABASE_URL_TEST to a Postgres with the SeatSignal schema applied
// (e.g. a Neon branch). Run: bun --env-file=.env.local run test:integration
const url = process.env.DATABASE_URL_TEST;

describe.skipIf(!url)("repositories (integration)", () => {
  // describe.skipIf still evaluates the factory body to register tests before
  // deciding to skip, so neon() is called even when url is undefined. We supply a
  // structurally-valid placeholder so neon() doesn't throw at construction time;
  // the connection is never used because all tests are skipped when url is unset.
  const db = drizzle(
    neon(
      url ??
        "postgresql://placeholder:placeholder@placeholder.neon.tech/placeholder",
    ),
    { schema },
  );
  const spotRepo = new SpotRepository(db);
  const reportRepo = new ReportRepository(db);
  const tileRepo = new SeededTileRepository(db);
  const NOW = new Date();

  beforeAll(async () => {
    await db.execute(sql`delete from reports`);
    await db.execute(sql`delete from spots`);
    await db.execute(sql`delete from seeded_tiles`);
  });

  afterAll(async () => {
    await db.execute(sql`delete from reports`);
    await db.execute(sql`delete from spots`);
    await db.execute(sql`delete from seeded_tiles`);
  });

  it("upsertManyByOsmId inserts and dedupes on (osmType, osmId)", async () => {
    const row = {
      osmId: 5550001,
      osmType: "node",
      source: "osm" as const,
      amenity: "cafe" as const,
      name: "Dedupe Cafe",
      lat: 14.61,
      lon: 120.96,
    };
    expect(await spotRepo.upsertManyByOsmId([row])).toBe(1);
    expect(await spotRepo.upsertManyByOsmId([row])).toBe(0); // duplicate skipped
  });

  it("findWithinBounds respects bbox edges inclusively and the limit", async () => {
    await spotRepo.upsertManyByOsmId([
      {
        osmId: 5550002,
        osmType: "node",
        source: "osm",
        amenity: "cafe",
        name: "On South Edge",
        lat: 14.6,
        lon: 120.97,
      },
      {
        osmId: 5550003,
        osmType: "node",
        source: "osm",
        amenity: "cafe",
        name: "Outside North",
        lat: 14.71,
        lon: 120.97,
      },
    ]);
    const inBox = await spotRepo.findWithinBounds(
      { south: 14.6, west: 120.95, north: 14.7, east: 121.0 },
      50,
    );
    const names = inBox.map((s) => s.name);
    expect(names).toContain("On South Edge"); // gte/lte → edge inclusive
    expect(names).not.toContain("Outside North");

    const limited = await spotRepo.findWithinBounds(
      { south: 14.0, west: 120.0, north: 15.0, east: 122.0 },
      1,
    );
    expect(limited).toHaveLength(1);
  });

  it("findActiveForSpots applies the 90-minute cutoff", async () => {
    const spot = (
      await spotRepo.findWithinBounds(
        { south: 14.0, west: 120.0, north: 15.0, east: 122.0 },
        1,
      )
    )[0];
    expect(spot).toBeDefined();
    // biome-ignore lint/style/noNonNullAssertion: asserted above
    const spotId = spot!.id;
    await db.insert(schema.reports).values([
      {
        spotId,
        seats: "half",
        noise: "quiet",
        outlets: "yes",
        createdAt: new Date(NOW.getTime() - 30 * 60_000),
      },
      {
        spotId,
        seats: "full",
        noise: "loud",
        outlets: "no",
        createdAt: new Date(NOW.getTime() - 120 * 60_000),
      },
    ]);
    const active = await reportRepo.findActiveForSpots([spotId], NOW);
    expect(active).toHaveLength(1);
    expect(active[0]?.seats).toBe("half");
  });

  it("cascade delete removes reports with their spot", async () => {
    const inserted = await db
      .insert(schema.spots)
      .values({
        source: "user",
        amenity: "other",
        name: "Doomed Spot",
        lat: 14.62,
        lon: 120.97,
      })
      .returning({ id: schema.spots.id });
    // biome-ignore lint/style/noNonNullAssertion: just inserted
    const id = inserted[0]!.id;
    await db
      .insert(schema.reports)
      .values({ spotId: id, seats: "empty", noise: "quiet", outlets: "yes" });
    await db.execute(sql`delete from spots where id = ${id}`);
    expect(await reportRepo.findActiveForSpots([id], NOW)).toHaveLength(0);
  });

  it("seeded tiles: fresh keys round-trip and TTL filtering", async () => {
    await tileRepo.markSeeded(["14.6:120.95", "14.6:121"], NOW);
    expect(
      (
        await tileRepo.findFreshKeys(
          ["14.6:120.95", "14.6:121", "9.9:9.9"],
          NOW,
        )
      ).sort(),
    ).toEqual(["14.6:120.95", "14.6:121"]);
    // re-mark refreshes without throwing (upsert), stale-time query excludes old rows
    await tileRepo.markSeeded(
      ["14.6:120.95"],
      new Date(NOW.getTime() - 25 * 3_600_000),
    );
    expect(await tileRepo.findFreshKeys(["14.6:120.95"], NOW)).toEqual([]);
  });

  it("insert + findRecentForSpot + counters", async () => {
    const spot = (
      await spotRepo.findWithinBounds(
        { south: 14.0, west: 120.0, north: 15.0, east: 122.0 },
        1,
      )
    )[0];
    // biome-ignore lint/style/noNonNullAssertion: seeded in earlier test
    const spotId = spot!.id;
    const inserted = await reportRepo.insert({
      spotId,
      seats: "empty",
      noise: "quiet",
      outlets: "yes",
      deviceId: "dev-1",
      ipHash: "ip-1",
    });
    expect(inserted.id).toBeGreaterThan(0);
    const recent = await reportRepo.findRecentForSpot(spotId, 50);
    expect(recent[0]?.id).toBe(inserted.id); // newest first
    expect(
      await reportRepo.countForSpotSince(
        spotId,
        new Date(NOW.getTime() - 3_600_000),
      ),
    ).toBeGreaterThan(0);
    expect(
      await reportRepo.countForIpSince(
        "ip-1",
        new Date(NOW.getTime() - 3_600_000),
      ),
    ).toBe(1);
    const latest = await reportRepo.findLatestForDeviceAtSpot("dev-1", spotId);
    expect(latest?.id).toBe(inserted.id);
  });

  it("countUserSpotsForIpSince counts only user spots by creator hash", async () => {
    await spotRepo.insertOne({
      source: "user",
      amenity: "other",
      name: "User Spot RL",
      lat: 14.63,
      lon: 120.99,
      createdIpHash: "ip-rl",
    });
    expect(
      await spotRepo.countUserSpotsForIpSince(
        "ip-rl",
        new Date(NOW.getTime() - 3_600_000),
      ),
    ).toBe(1);
    expect(
      await spotRepo.countUserSpotsForIpSince(
        "ip-other",
        new Date(NOW.getTime() - 3_600_000),
      ),
    ).toBe(0);
  });

  it("deleteOlderThan removes only rows past the cutoff", async () => {
    const spot = (
      await spotRepo.findWithinBounds(
        { south: 14.0, west: 120.0, north: 15.0, east: 122.0 },
        1,
      )
    )[0];
    // biome-ignore lint/style/noNonNullAssertion: seeded in earlier test
    const spotId = spot!.id;
    await db.insert(schema.reports).values([
      {
        spotId,
        seats: "half",
        noise: "quiet",
        outlets: "yes",
        createdAt: new Date(NOW.getTime() - 200 * 60_000),
      },
      {
        spotId,
        seats: "half",
        noise: "quiet",
        outlets: "yes",
        createdAt: new Date(NOW.getTime() - 5 * 60_000),
      },
    ]);
    const deleted = await reportRepo.deleteOlderThan(
      new Date(NOW.getTime() - 90 * 60_000),
    );
    expect(deleted).toBeGreaterThanOrEqual(1);
    const stillThere = await reportRepo.findActiveForSpots([spotId], NOW);
    expect(stillThere.length).toBeGreaterThanOrEqual(1); // the 5-min report survives
  });
});
