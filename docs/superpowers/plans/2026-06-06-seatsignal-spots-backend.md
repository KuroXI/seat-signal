# SeatSignal Spots Backend Implementation Plan (Plan 2 of 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The complete spots read+seed backend: Overpass gateway, OOP repositories/services with the composition root, DTO boundary, and the `spots.getInViewport` / `getById` / `seedViewport` tRPC procedures — verified live against Neon + real Overpass.

**Architecture:** Router → Service → Repository/Gateway → db singleton, wired by `buildServices()` in `createTRPCContext`. Services return plain DTOs (abuse columns never serialized). Status aggregation reuses the existing pure `computeStatus`; tile-grid caching reuses `tileKeysForBbox`/`snapBboxToTileGrid`. The polled read path never calls Overpass; seeding is an explicit mutation with a 24h DB-backed tile cache and graceful degradation.

**Tech Stack:** Bun, Biome, TypeScript, tRPC v11, Drizzle (neon-http), Zod v4, Vitest (unit + gated integration), Overpass API.

**Spec:** `docs/superpowers/specs/2026-06-06-seatsignal-design.md`
**Foundation state (commits through `a6eec09`):** env split (`@/env` server-only, `@/env.client`), schema migrated on Neon (`spots`, `reports`, `seeded_tiles` — types `Spot`, `NewSpot`, `Report` exported from `@/server/db/schema`), `@/server/db` exports `db` + `Database` type (server-only), tRPC + superjson + `health` E2E, `computeStatus`/`AggregatedStatus` in `@/server/domain/status`, `Bbox`/`haversineMeters`/`snapBboxToTileGrid`/`tileKey`/`tileKeysForBbox` in `@/lib/geo`, constants in `@/lib/constants` (`MIN_SPOT_ZOOM=13`, `VIEWPORT_SPOT_LIMIT=200`, `REPORT_TTL_MIN=90`, `SEED_TILE_TTL_HOURS=24`).

**Conventions for every task:** run `bun run lint`, `bun run test`, `bunx tsc --noEmit` before each commit; Biome may reformat — that's fine; repositories/services must import the `Database` type as `import type` (the value import is server-only-guarded and would crash Vitest).

---

### Task 1: Overpass response parser (fixture TDD)

**Files:**
- Create: `tests/fixtures/overpass-response.json`
- Test: `tests/unit/gateways/overpass.parse.test.ts`
- Create: `src/server/gateways/overpass.parse.ts`

- [ ] **Step 1: Save the fixture** — `tests/fixtures/overpass-response.json`:

```json
{
  "version": 0.6,
  "generator": "Overpass API",
  "elements": [
    {
      "type": "node",
      "id": 1234567890,
      "lat": 14.5991,
      "lon": 120.9839,
      "tags": { "amenity": "cafe", "name": "Kape Tala", "addr:street": "Taft Avenue" }
    },
    {
      "type": "way",
      "id": 987654321,
      "center": { "lat": 14.6012, "lon": 120.989 },
      "tags": { "amenity": "library", "name": "City Library Annex" }
    },
    {
      "type": "node",
      "id": 111222333,
      "lat": 14.6005,
      "lon": 120.9851,
      "tags": { "amenity": "cafe" }
    },
    {
      "type": "node",
      "id": 444555666,
      "lat": 14.6021,
      "lon": 120.9877,
      "tags": { "amenity": "coworking_space", "name": "HiveDesk Manila" }
    },
    {
      "type": "way",
      "id": 777888999,
      "tags": { "amenity": "cafe", "name": "No Center Cafe" }
    }
  ]
}
```

- [ ] **Step 2: Write the failing test** — `tests/unit/gateways/overpass.parse.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import fixture from "../../fixtures/overpass-response.json";
import { parseOverpassJSON } from "@/server/gateways/overpass.parse";

describe("parseOverpassJSON", () => {
  const places = parseOverpassJSON(fixture);

  it("parses a named node with direct coordinates", () => {
    const cafe = places.find((p) => p.osmId === 1234567890);
    expect(cafe).toEqual({
      osmId: 1234567890,
      osmType: "node",
      name: "Kape Tala",
      lat: 14.5991,
      lon: 120.9839,
      amenity: "cafe",
      address: "Taft Avenue",
    });
  });

  it("parses a way using its center coordinates", () => {
    const lib = places.find((p) => p.osmId === 987654321);
    expect(lib?.osmType).toBe("way");
    expect(lib?.lat).toBe(14.6012);
    expect(lib?.lon).toBe(120.989);
    expect(lib?.amenity).toBe("library");
    expect(lib?.address).toBeNull();
  });

  it("maps coworking_space to the coworking amenity", () => {
    expect(places.find((p) => p.osmId === 444555666)?.amenity).toBe("coworking");
  });

  it("skips unnamed elements", () => {
    expect(places.find((p) => p.osmId === 111222333)).toBeUndefined();
  });

  it("skips ways without center coordinates", () => {
    expect(places.find((p) => p.osmId === 777888999)).toBeUndefined();
  });

  it("returns empty array for empty elements", () => {
    expect(parseOverpassJSON({ elements: [] })).toEqual([]);
  });

  it("tolerates missing elements key", () => {
    expect(parseOverpassJSON({})).toEqual([]);
  });
});
```

- [ ] **Step 3: Run to verify failure** — `bun run test` → FAIL: cannot resolve `@/server/gateways/overpass.parse`.

Note: importing JSON requires `"resolveJsonModule": true` — the scaffolded tsconfig has it; if tsc complains, add it to `compilerOptions`.

- [ ] **Step 4: Implement** — `src/server/gateways/overpass.parse.ts`:

```ts
import type { Spot } from "@/server/db/schema";

export type OverpassPlace = {
  osmId: number;
  osmType: "node" | "way";
  name: string;
  lat: number;
  lon: number;
  amenity: Spot["amenity"];
  address: string | null;
};

type OverpassElement = {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
};

const AMENITY_MAP: Record<string, Spot["amenity"]> = {
  cafe: "cafe",
  library: "library",
  coworking_space: "coworking",
};

export function parseOverpassJSON(json: unknown): OverpassPlace[] {
  const elements = (json as { elements?: OverpassElement[] })?.elements ?? [];
  const places: OverpassPlace[] = [];
  for (const el of elements) {
    if (el.type !== "node" && el.type !== "way") continue;
    if (typeof el.id !== "number") continue;
    const name = el.tags?.name;
    if (!name) continue; // unnamed places are useless in a list UI
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (typeof lat !== "number" || typeof lon !== "number") continue;
    const amenity = AMENITY_MAP[el.tags?.amenity ?? ""] ?? "other";
    places.push({
      osmId: el.id,
      osmType: el.type,
      name,
      lat,
      lon,
      amenity,
      address: el.tags?.["addr:street"] ?? null,
    });
  }
  return places;
}
```

- [ ] **Step 5: Run to verify pass** — `bun run test` → all green (30 unit tests: 23 prior + 7 new).

- [ ] **Step 6: Commit**

```bash
git add tests/fixtures/overpass-response.json tests/unit/gateways/overpass.parse.test.ts src/server/gateways/overpass.parse.ts
git commit -m "feat: add Overpass response parser (fixture TDD)"
```

---

### Task 2: OverpassClient gateway (TDD, injected fetch)

**Files:**
- Test: `tests/unit/gateways/overpass.client.test.ts`
- Create: `src/server/gateways/overpass.client.ts`

- [ ] **Step 1: Write the failing tests** — `tests/unit/gateways/overpass.client.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { buildOverpassQuery, OverpassClient } from "@/server/gateways/overpass.client";

const BBOX = { south: 14.6, west: 120.95, north: 14.65, east: 121.0 };

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

describe("buildOverpassQuery", () => {
  it("includes the bbox in south,west,north,east order and the amenity filters", () => {
    const q = buildOverpassQuery(BBOX);
    expect(q).toContain("(14.6,120.95,14.65,121)");
    expect(q).toContain('"amenity"~"^(cafe|library)$"');
    expect(q).toContain('"amenity"="coworking_space"');
    expect(q).toContain("out center tags");
  });
});

describe("OverpassClient", () => {
  it("POSTs the query with a descriptive User-Agent and parses the response", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      okResponse({
        elements: [
          {
            type: "node",
            id: 42,
            lat: 14.61,
            lon: 120.96,
            tags: { amenity: "cafe", name: "Testpresso" },
          },
        ],
      }),
    );
    const client = new OverpassClient("https://overpass.test/api", fetchFn as typeof fetch);
    const places = await client.fetchStudySpots(BBOX);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("https://overpass.test/api");
    expect(init.method).toBe("POST");
    expect(init.headers["User-Agent"]).toMatch(/SeatSignal/);
    expect(init.body).toContain("(14.6,120.95,14.65,121)");
    expect(init.signal).toBeInstanceOf(AbortSignal);

    expect(places).toHaveLength(1);
    expect(places[0]?.name).toBe("Testpresso");
  });

  it("throws on non-200 responses", async () => {
    const fetchFn = vi.fn().mockResolvedValue(new Response("rate limited", { status: 429 }));
    const client = new OverpassClient("https://overpass.test/api", fetchFn as typeof fetch);
    await expect(client.fetchStudySpots(BBOX)).rejects.toThrow(/429/);
  });

  it("propagates fetch failures (timeouts, network errors)", async () => {
    const fetchFn = vi.fn().mockRejectedValue(new Error("The operation timed out"));
    const client = new OverpassClient("https://overpass.test/api", fetchFn as typeof fetch);
    await expect(client.fetchStudySpots(BBOX)).rejects.toThrow(/timed out/);
  });
});
```

- [ ] **Step 2: Run to verify failure** — `bun run test` → FAIL: cannot resolve `@/server/gateways/overpass.client`.

- [ ] **Step 3: Implement** — `src/server/gateways/overpass.client.ts`:

```ts
import type { Bbox } from "@/lib/geo";
import { type OverpassPlace, parseOverpassJSON } from "./overpass.parse";

const TIMEOUT_MS = 8_000;

export function buildOverpassQuery(bbox: Bbox): string {
  const b = `(${bbox.south},${bbox.west},${bbox.north},${bbox.east})`;
  return [
    "[out:json][timeout:8];",
    "(",
    `  node["amenity"~"^(cafe|library)$"]${b};`,
    `  way["amenity"~"^(cafe|library)$"]${b};`,
    `  node["amenity"="coworking_space"]${b};`,
    `  way["amenity"="coworking_space"]${b};`,
    ");",
    "out center tags;",
  ].join("\n");
}

export class OverpassClient {
  constructor(
    private readonly baseUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs: number = TIMEOUT_MS,
  ) {}

  async fetchStudySpots(bbox: Bbox): Promise<OverpassPlace[]> {
    const res = await this.fetchFn(this.baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        // Overpass usage policy asks for an identifying User-Agent.
        "User-Agent": "SeatSignal/0.1 (crowdsourced study-spot finder)",
      },
      body: buildOverpassQuery(bbox),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`Overpass request failed: ${res.status}`);
    }
    return parseOverpassJSON(await res.json());
  }
}
```

Note: `(14.6,120.95,14.65,121)` in the test works because JS number→string drops the trailing zero of `121.0`. That's fine — Overpass accepts both.

- [ ] **Step 4: Run to verify pass** — `bun run test` → all green (34 unit tests).

- [ ] **Step 5: Commit**

```bash
git add tests/unit/gateways/overpass.client.test.ts src/server/gateways/overpass.client.ts
git commit -m "feat: add OverpassClient gateway with injected fetch (TDD)"
```

---

### Task 3: Spot DTO boundary (TDD)

**Files:**
- Test: `tests/unit/domain/spot.dto.test.ts`
- Create: `src/server/domain/spot.dto.ts`

- [ ] **Step 1: Write the failing tests** — `tests/unit/domain/spot.dto.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { Spot } from "@/server/db/schema";
import type { AggregatedStatus } from "@/server/domain/status";
import { toSpotDTO } from "@/server/domain/spot.dto";

const SPOT: Spot = {
  id: "11111111-1111-4111-8111-111111111111",
  osmId: 1234567890,
  osmType: "node",
  source: "osm",
  amenity: "cafe",
  name: "Kape Tala",
  lat: 14.5991,
  lon: 120.9839,
  address: "Taft Avenue",
  createdAt: new Date("2026-06-01T00:00:00Z"),
};

const STATUS: AggregatedStatus = {
  seats: "half",
  noise: "quiet",
  outlets: "yes",
  reportCount: 3,
  lastReportAt: new Date("2026-06-06T11:55:00Z"),
  confidence: "medium",
};

describe("toSpotDTO", () => {
  it("maps display fields and attaches status", () => {
    const dto = toSpotDTO(SPOT, STATUS);
    expect(dto).toEqual({
      id: SPOT.id,
      name: "Kape Tala",
      amenity: "cafe",
      source: "osm",
      lat: 14.5991,
      lon: 120.9839,
      address: "Taft Avenue",
      status: STATUS,
    });
  });

  it("carries null status for spots without fresh reports", () => {
    expect(toSpotDTO(SPOT, null).status).toBeNull();
  });

  it("never exposes internal columns (osmId, osmType, createdAt)", () => {
    const dto = toSpotDTO(SPOT, STATUS) as Record<string, unknown>;
    expect(dto.osmId).toBeUndefined();
    expect(dto.osmType).toBeUndefined();
    expect(dto.createdAt).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run to verify failure** — `bun run test` → FAIL: cannot resolve `@/server/domain/spot.dto`.

- [ ] **Step 3: Implement** — `src/server/domain/spot.dto.ts`:

```ts
import type { Spot } from "@/server/db/schema";
import type { AggregatedStatus } from "@/server/domain/status";

export type SpotWithStatusDTO = {
  id: string;
  name: string;
  amenity: Spot["amenity"];
  source: Spot["source"];
  lat: number;
  lon: number;
  address: string | null;
  status: AggregatedStatus | null;
};

// Explicit field picks — never spread a row into a DTO. The Report row carries
// abuse columns (deviceId, ipHash, reporter coords) and the same discipline
// applies to every DTO in this directory.
export function toSpotDTO(spot: Spot, status: AggregatedStatus | null): SpotWithStatusDTO {
  return {
    id: spot.id,
    name: spot.name,
    amenity: spot.amenity,
    source: spot.source,
    lat: spot.lat,
    lon: spot.lon,
    address: spot.address,
    status,
  };
}
```

- [ ] **Step 4: Run to verify pass** — `bun run test` → all green (37 unit tests).

- [ ] **Step 5: Commit**

```bash
git add tests/unit/domain/spot.dto.test.ts src/server/domain/spot.dto.ts
git commit -m "feat: add SpotWithStatus DTO boundary (TDD)"
```

---

### Task 4: Repositories + gated integration tests

**Files:**
- Create: `src/server/repositories/spot.repository.ts`, `src/server/repositories/report.repository.ts`, `src/server/repositories/seeded-tile.repository.ts`
- Create: `vitest.integration.config.ts`
- Test: `tests/integration/repositories.test.ts`
- Modify: `package.json` (add `test:integration` script)

- [ ] **Step 1: Implement SpotRepository** — `src/server/repositories/spot.repository.ts`:

```ts
import { and, eq, gte, lte } from "drizzle-orm";
import type { Bbox } from "@/lib/geo";
// import type only — the value module is server-only-guarded and would crash Vitest.
import type { Database } from "@/server/db";
import { type NewSpot, type Spot, spots } from "@/server/db/schema";

export class SpotRepository {
  constructor(private readonly db: Database) {}

  async findById(id: string): Promise<Spot | undefined> {
    const rows = await this.db.select().from(spots).where(eq(spots.id, id)).limit(1);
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
}
```

- [ ] **Step 2: Implement ReportRepository** — `src/server/repositories/report.repository.ts`:

```ts
import { and, gt, inArray } from "drizzle-orm";
import { REPORT_TTL_MIN } from "@/lib/constants";
import type { Database } from "@/server/db";
import { type Report, reports } from "@/server/db/schema";

export class ReportRepository {
  constructor(private readonly db: Database) {}

  /** Non-expired reports (within REPORT_TTL_MIN of `now`) for the given spots. */
  findActiveForSpots(spotIds: string[], now: Date): Promise<Report[]> {
    if (spotIds.length === 0) return Promise.resolve([]);
    const cutoff = new Date(now.getTime() - REPORT_TTL_MIN * 60_000);
    return this.db
      .select()
      .from(reports)
      .where(and(inArray(reports.spotId, spotIds), gt(reports.createdAt, cutoff)));
  }
}
```

- [ ] **Step 3: Implement SeededTileRepository** — `src/server/repositories/seeded-tile.repository.ts`:

```ts
import { and, gte, inArray, sql } from "drizzle-orm";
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
      .where(and(inArray(seededTiles.tileKey, tileKeys), gte(seededTiles.seededAt, cutoff)));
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
}
```

- [ ] **Step 4: Integration test config** — `vitest.integration.config.ts`:

```ts
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/integration/**/*.test.ts"],
    environment: "node",
    // serial — tests share one database
    fileParallelism: false,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
```

Add to `package.json` scripts: `"test:integration": "vitest run --config vitest.integration.config.ts"`.

- [ ] **Step 5: Write integration tests** — `tests/integration/repositories.test.ts`:

```ts
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";
import { ReportRepository } from "@/server/repositories/report.repository";
import { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import { SpotRepository } from "@/server/repositories/spot.repository";

// Gated: set DATABASE_URL_TEST to a Postgres with the SeatSignal schema applied
// (e.g. a Neon branch). Run: bun --env-file=.env.local run test:integration
const url = process.env.DATABASE_URL_TEST;

describe.skipIf(!url)("repositories (integration)", () => {
  // biome-ignore lint/style/noNonNullAssertion: guarded by skipIf
  const db = drizzle(neon(url!), { schema });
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
      { osmId: 5550002, osmType: "node", source: "osm", amenity: "cafe", name: "On South Edge", lat: 14.6, lon: 120.97 },
      { osmId: 5550003, osmType: "node", source: "osm", amenity: "cafe", name: "Outside North", lat: 14.71, lon: 120.97 },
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
    const spot = (await spotRepo.findWithinBounds({ south: 14.0, west: 120.0, north: 15.0, east: 122.0 }, 1))[0];
    expect(spot).toBeDefined();
    // biome-ignore lint/style/noNonNullAssertion: asserted above
    const spotId = spot!.id;
    await db.insert(schema.reports).values([
      { spotId, seats: "half", noise: "quiet", outlets: "yes", createdAt: new Date(NOW.getTime() - 30 * 60_000) },
      { spotId, seats: "full", noise: "loud", outlets: "no", createdAt: new Date(NOW.getTime() - 120 * 60_000) },
    ]);
    const active = await reportRepo.findActiveForSpots([spotId], NOW);
    expect(active).toHaveLength(1);
    expect(active[0]?.seats).toBe("half");
  });

  it("cascade delete removes reports with their spot", async () => {
    const inserted = await db
      .insert(schema.spots)
      .values({ source: "user", amenity: "other", name: "Doomed Spot", lat: 14.62, lon: 120.97 })
      .returning({ id: schema.spots.id });
    // biome-ignore lint/style/noNonNullAssertion: just inserted
    const id = inserted[0]!.id;
    await db.insert(schema.reports).values({ spotId: id, seats: "empty", noise: "quiet", outlets: "yes" });
    await db.execute(sql`delete from spots where id = ${id}`);
    expect(await reportRepo.findActiveForSpots([id], NOW)).toHaveLength(0);
  });

  it("seeded tiles: fresh keys round-trip and TTL filtering", async () => {
    await tileRepo.markSeeded(["14.6:120.95", "14.6:121"], NOW);
    expect((await tileRepo.findFreshKeys(["14.6:120.95", "14.6:121", "9.9:9.9"], NOW)).sort()).toEqual(
      ["14.6:120.95", "14.6:121"],
    );
    // re-mark refreshes without throwing (upsert), stale-time query excludes old rows
    await tileRepo.markSeeded(["14.6:120.95"], new Date(NOW.getTime() - 25 * 3_600_000));
    expect(await tileRepo.findFreshKeys(["14.6:120.95"], NOW)).toEqual([]);
  });
});
```

- [ ] **Step 6: Verify** — `bun run test` (unit suite untouched, all green), `bunx tsc --noEmit`, `bun run lint`. Then `bun run test:integration` → suite is SKIPPED when `DATABASE_URL_TEST` unset (expected locally unless a test branch exists). If the user provides `DATABASE_URL_TEST` (Neon branch with migrations applied), run `bun --env-file=.env.local run test:integration` → 5 passed.

- [ ] **Step 7: Commit**

```bash
git add src/server/repositories vitest.integration.config.ts tests/integration package.json
git commit -m "feat: add spot/report/seeded-tile repositories with gated integration tests"
```

---

### Task 5: SpotService (TDD, mocked dependencies)

**Files:**
- Test: `tests/unit/services/spot.service.test.ts`
- Create: `src/server/services/spot.service.ts`

- [ ] **Step 1: Write the failing tests** — `tests/unit/services/spot.service.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import type { Report, Spot } from "@/server/db/schema";
import type { OverpassClient } from "@/server/gateways/overpass.client";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import type { SpotRepository } from "@/server/repositories/spot.repository";
import { SpotService } from "@/server/services/spot.service";

const NOW = new Date("2026-06-06T12:00:00Z");
const clock = () => NOW;
const VIEWPORT = { south: 14.6, west: 120.95, north: 14.65, east: 121.0, zoom: 15 };

function spot(id: string, name: string): Spot {
  return {
    id,
    osmId: null,
    osmType: null,
    source: "user",
    amenity: "cafe",
    name,
    lat: 14.61,
    lon: 120.96,
    address: null,
    createdAt: new Date("2026-06-01T00:00:00Z"),
  };
}

function reportRow(spotId: string, minutesAgo: number): Report {
  return {
    id: 1,
    spotId,
    seats: "half",
    noise: "quiet",
    outlets: "yes",
    deviceId: "secret-device",
    ipHash: "secret-hash",
    reporterLat: 14.61,
    reporterLon: 120.96,
    createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  };
}

function makeService(overrides: {
  spots?: Partial<SpotRepository>;
  reports?: Partial<ReportRepository>;
  tiles?: Partial<SeededTileRepository>;
  overpass?: Partial<OverpassClient>;
}) {
  const spotRepo = {
    findById: vi.fn().mockResolvedValue(undefined),
    findWithinBounds: vi.fn().mockResolvedValue([]),
    upsertManyByOsmId: vi.fn().mockResolvedValue(0),
    ...overrides.spots,
  } as unknown as SpotRepository;
  const reportRepo = {
    findActiveForSpots: vi.fn().mockResolvedValue([]),
    ...overrides.reports,
  } as unknown as ReportRepository;
  const tileRepo = {
    findFreshKeys: vi.fn().mockResolvedValue([]),
    markSeeded: vi.fn().mockResolvedValue(undefined),
    ...overrides.tiles,
  } as unknown as SeededTileRepository;
  const overpass = {
    fetchStudySpots: vi.fn().mockResolvedValue([]),
    ...overrides.overpass,
  } as unknown as OverpassClient;
  return {
    service: new SpotService(spotRepo, reportRepo, tileRepo, overpass, clock),
    spotRepo,
    reportRepo,
    tileRepo,
    overpass,
  };
}

describe("SpotService.listInBounds", () => {
  it("returns [] below the zoom guard without touching the db", async () => {
    const { service, spotRepo } = makeService({});
    expect(await service.listInBounds({ ...VIEWPORT, zoom: 12 })).toEqual([]);
    expect(spotRepo.findWithinBounds).not.toHaveBeenCalled();
  });

  it("aggregates fresh reports into DTO status with ONE reports query", async () => {
    const a = spot("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Has Reports");
    const b = spot("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "No Reports");
    const { service, reportRepo } = makeService({
      spots: { findWithinBounds: vi.fn().mockResolvedValue([a, b]) },
      reports: { findActiveForSpots: vi.fn().mockResolvedValue([reportRow(a.id, 10)]) },
    });
    const dtos = await service.listInBounds(VIEWPORT);
    expect(reportRepo.findActiveForSpots).toHaveBeenCalledTimes(1);
    expect(reportRepo.findActiveForSpots).toHaveBeenCalledWith([a.id, b.id], NOW);
    expect(dtos.find((d) => d.id === a.id)?.status?.seats).toBe("half");
    expect(dtos.find((d) => d.id === b.id)?.status).toBeNull();
  });

  it("DTOs never contain abuse columns", async () => {
    const a = spot("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Has Reports");
    const { service } = makeService({
      spots: { findWithinBounds: vi.fn().mockResolvedValue([a]) },
      reports: { findActiveForSpots: vi.fn().mockResolvedValue([reportRow(a.id, 10)]) },
    });
    const json = JSON.stringify(await service.listInBounds(VIEWPORT));
    expect(json).not.toContain("secret-device");
    expect(json).not.toContain("secret-hash");
    expect(json).not.toContain("deviceId");
    expect(json).not.toContain("ipHash");
  });

  it("skips the reports query when no spots are in view", async () => {
    const { service, reportRepo } = makeService({});
    expect(await service.listInBounds(VIEWPORT)).toEqual([]);
    expect(reportRepo.findActiveForSpots).not.toHaveBeenCalled();
  });
});

describe("SpotService.getById", () => {
  it("returns null for unknown id", async () => {
    const { service } = makeService({});
    expect(await service.getById("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")).toBeNull();
  });

  it("returns DTO with aggregated status", async () => {
    const a = spot("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "Solo");
    const { service } = makeService({
      spots: { findById: vi.fn().mockResolvedValue(a) },
      reports: { findActiveForSpots: vi.fn().mockResolvedValue([reportRow(a.id, 5)]) },
    });
    const dto = await service.getById(a.id);
    expect(dto?.name).toBe("Solo");
    expect(dto?.status?.reportCount).toBe(1);
  });
});

describe("SpotService.seedViewport", () => {
  it("short-circuits below the zoom guard", async () => {
    const { service, overpass } = makeService({});
    expect(await service.seedViewport({ ...VIEWPORT, zoom: 11 })).toEqual({ seeded: 0, cached: true });
    expect(overpass.fetchStudySpots).not.toHaveBeenCalled();
  });

  it("short-circuits when every tile is fresh", async () => {
    const { service, overpass } = makeService({
      tiles: { findFreshKeys: vi.fn().mockImplementation((keys: string[]) => Promise.resolve(keys)) },
    });
    expect(await service.seedViewport(VIEWPORT)).toEqual({ seeded: 0, cached: true });
    expect(overpass.fetchStudySpots).not.toHaveBeenCalled();
  });

  it("fetches, upserts, and marks stale tiles seeded", async () => {
    const upsert = vi.fn().mockResolvedValue(2);
    const markSeeded = vi.fn().mockResolvedValue(undefined);
    const { service, overpass } = makeService({
      spots: { upsertManyByOsmId: upsert },
      tiles: { findFreshKeys: vi.fn().mockResolvedValue([]), markSeeded },
      overpass: {
        fetchStudySpots: vi.fn().mockResolvedValue([
          { osmId: 1, osmType: "node", name: "A", lat: 14.61, lon: 120.96, amenity: "cafe", address: null },
          { osmId: 2, osmType: "way", name: "B", lat: 14.62, lon: 120.97, amenity: "library", address: "X St" },
        ]),
      },
    });
    expect(await service.seedViewport(VIEWPORT)).toEqual({ seeded: 2, cached: false });
    expect(overpass.fetchStudySpots).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledWith([
      expect.objectContaining({ osmId: 1, osmType: "node", source: "osm", amenity: "cafe", name: "A" }),
      expect.objectContaining({ osmId: 2, osmType: "way", source: "osm", amenity: "library", address: "X St" }),
    ]);
    expect(markSeeded).toHaveBeenCalledWith(expect.arrayContaining(["14.6:120.95"]), NOW);
  });

  it("swallows Overpass failures and reports cached (graceful degrade)", async () => {
    const markSeeded = vi.fn();
    const { service } = makeService({
      tiles: { findFreshKeys: vi.fn().mockResolvedValue([]), markSeeded },
      overpass: { fetchStudySpots: vi.fn().mockRejectedValue(new Error("503")) },
    });
    expect(await service.seedViewport(VIEWPORT)).toEqual({ seeded: 0, cached: true });
    expect(markSeeded).not.toHaveBeenCalled(); // failed seed must NOT mark tiles fresh
  });
});
```

- [ ] **Step 2: Run to verify failure** — `bun run test` → FAIL: cannot resolve `@/server/services/spot.service`.

- [ ] **Step 3: Implement** — `src/server/services/spot.service.ts`:

```ts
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
    const rows = await this.spotRepo.findWithinBounds(viewport, VIEWPORT_SPOT_LIMIT);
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
    return rows.map((s) => toSpotDTO(s, computeStatus(bySpot.get(s.id) ?? [], now)));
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
      places = await this.overpass.fetchStudySpots(snapBboxToTileGrid(viewport));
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
```

- [ ] **Step 4: Run to verify pass** — `bun run test` → all green (47 unit tests). Plus `bun run lint`, `bunx tsc --noEmit`.

- [ ] **Step 5: Commit**

```bash
git add tests/unit/services/spot.service.test.ts src/server/services/spot.service.ts
git commit -m "feat: add SpotService with read path and tile-cached seeding (TDD)"
```

---

### Task 6: Zod schemas, spots router, composition root

**Files:**
- Create: `src/server/schemas/spot.schema.ts`
- Create: `src/server/api/routers/spots.router.ts`
- Modify: `src/server/api/context.ts` (buildServices composition root)
- Modify: `src/server/api/root.ts` (mount spots router)

- [ ] **Step 1: Schemas** — `src/server/schemas/spot.schema.ts`:

```ts
import { z } from "zod";

export const viewportSchema = z
  .object({
    south: z.number().min(-90).max(90),
    west: z.number().min(-180).max(180),
    north: z.number().min(-90).max(90),
    east: z.number().min(-180).max(180),
    zoom: z.number().int().min(0).max(22),
  })
  .refine((b) => b.north > b.south && b.east > b.west, {
    message: "bbox must have north > south and east > west",
  });

export const spotIdSchema = z.object({ id: z.uuid() });
```

(zod v4: `z.uuid()` is the current API, mirrors the `z.url()` usage in `src/env.ts`.)

- [ ] **Step 2: Router** — `src/server/api/routers/spots.router.ts`:

```ts
import { spotIdSchema, viewportSchema } from "@/server/schemas/spot.schema";
import { createTRPCRouter, publicProcedure } from "../trpc";

export const spotsRouter = createTRPCRouter({
  getInViewport: publicProcedure
    .input(viewportSchema)
    .query(({ ctx, input }) => ctx.services.spots.listInBounds(input)),
  getById: publicProcedure
    .input(spotIdSchema)
    .query(({ ctx, input }) => ctx.services.spots.getById(input.id)),
  seedViewport: publicProcedure
    .input(viewportSchema)
    .mutation(({ ctx, input }) => ctx.services.spots.seedViewport(input)),
});
```

- [ ] **Step 3: Composition root** — modify `src/server/api/context.ts` to:

```ts
import { createHash } from "node:crypto";
import { env } from "@/env";
import { db } from "@/server/db";
import { OverpassClient } from "@/server/gateways/overpass.client";
import { ReportRepository } from "@/server/repositories/report.repository";
import { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import { SpotRepository } from "@/server/repositories/spot.repository";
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
  return {
    spots: new SpotService(spotRepo, reportRepo, tileRepo, overpass),
  };
}

export async function createTRPCContext(opts: { headers: Headers }) {
  const ip = opts.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return {
    db,
    ipHash: sha256(ip + env.IP_HASH_SALT),
    deviceId: opts.headers.get("x-device-id"),
    services: buildServices(),
  };
}

export type Context = Awaited<ReturnType<typeof createTRPCContext>>;
```

- [ ] **Step 4: Mount router** — modify `src/server/api/root.ts` to:

```ts
import { sql } from "drizzle-orm";
import { spotsRouter } from "./routers/spots.router";
import { createTRPCRouter, publicProcedure } from "./trpc";

export const appRouter = createTRPCRouter({
  health: publicProcedure.query(async ({ ctx }) => {
    const result = await ctx.db.execute(sql`select 1 as ok`);
    const first = Array.isArray(result) ? result[0] : result.rows[0];
    return { ok: first?.ok === 1, time: new Date() };
  }),
  spots: spotsRouter,
});

export type AppRouter = typeof appRouter;
```

(Keep the existing health implementation exactly as it is in the file — only add the `spots: spotsRouter` line and its import; the snippet above shows the expected end state.)

- [ ] **Step 5: Verify gate** — `bun run lint && bun run test && bunx tsc --noEmit && bun run build` → all green.

- [ ] **Step 6: Commit**

```bash
git add src/server/schemas src/server/api
git commit -m "feat: add spots router and buildServices composition root"
```

---

### Task 7: Live end-to-end verification (Neon + real Overpass)

**Files:**
- Create: `scripts/smoke-spots.ts` (committed — reused for later manual smokes)

- [ ] **Step 1: Smoke script** — `scripts/smoke-spots.ts`:

```ts
// Live smoke: seeds a small Manila bbox from real Overpass, then lists it back.
// Run: bun --env-file=.env.local scripts/smoke-spots.ts
import { createTRPCContext } from "@/server/api/context";
import { appRouter } from "@/server/api/root";

const ctx = await createTRPCContext({ headers: new Headers() });
const caller = appRouter.createCaller(ctx);

const viewport = { south: 14.58, west: 120.97, north: 14.6, east: 121.0, zoom: 15 };

const seed = await caller.spots.seedViewport(viewport);
console.log("seedViewport:", seed);

const spots = await caller.spots.getInViewport(viewport);
console.log(`getInViewport: ${spots.length} spots`);
console.log(spots.slice(0, 5).map((s) => `${s.name} (${s.amenity})`).join("\n"));

if (spots.length > 0) {
  // biome-ignore lint/style/noNonNullAssertion: guarded by length check
  const detail = await caller.spots.getById(spots[0]!.id);
  console.log("getById:", detail?.name, "status:", detail?.status);
}

const again = await caller.spots.seedViewport(viewport);
console.log("seedViewport again (must be cached):", again);
if (!again.cached) throw new Error("tile cache failed: second seed was not cached");
```

Note: `server-only` imports crash under plain `bun` — but `bun --env-file=.env.local` with Bun's default loader does not apply the react-server condition either. If the script fails with the server-only poison error, run it through Vitest instead: temporarily move the body into `tests/integration/smoke.test.ts` style — OR simpler: run `bun --conditions react-server --env-file=.env.local scripts/smoke-spots.ts`. Try plain first; use `--conditions react-server` if poisoned.

- [ ] **Step 2: Run it**

```bash
bun --env-file=.env.local scripts/smoke-spots.ts
```

Expected: `seedViewport: { seeded: <N >= 1>, cached: false }` (central Manila has named cafés in OSM), a list of named spots, `getById` returns a DTO with `status: null` (no reports yet), and the second seed returns `cached: true`. If Overpass is temporarily down: first seed returns `{ seeded: 0, cached: true }` — retry once after a minute before judging it broken.

- [ ] **Step 3: Verify the polled path stays Overpass-free** — re-run the script; `getInViewport` must return the same spots instantly (data now comes from Neon, not Overpass).

- [ ] **Step 4: Commit**

```bash
git add scripts/smoke-spots.ts
git commit -m "test: add live spots smoke script (seed + list + cache check)"
```

---

### Task 8: Plan 2 acceptance check

**Files:** none (verification only)

- [ ] **Step 1: Full gate**

```bash
bun run lint && bun run test && bunx tsc --noEmit && bun run build && bun run test:e2e
```

Expected: lint clean; 47 unit tests; tsc clean; build succeeds; smoke e2e passes.

- [ ] **Step 2: Health still green** — start dev server, `curl -s http://localhost:3000/api/trpc/health` → `"ok":true`, stop server.

- [ ] **Step 3: Clean tree** — `git status --short` → empty. Commit any stragglers with accurate messages.

---

## Out of scope (later plans)

- Plan 3: map + list UI, Zustand store, polling, Warm Café theme, replaces default page.tsx, wires `clientEnv`
- Plan 4: check-in flow (`reports`/`checkin` routers, `ReportService`, `rateLimitedProcedure`), detail page, geolocation, add-spot
- Plan 5: cleanup cron, WAF, Vercel deploy
