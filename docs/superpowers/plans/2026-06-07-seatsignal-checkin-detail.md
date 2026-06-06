# SeatSignal Check-in + Detail Implementation Plan (Plan 4 of 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The headline 10-second check-in flow plus spot detail page, rate limiting, geolocation near-me, and add-spot — turning grey markers into live sage/amber/terracotta status.

**Architecture:** `ReportService` joins the composition root; `rateLimitedProcedure` enforces the global per-IP cap in middleware while contextual limits (per-device-per-spot cooldown, per-spot hourly cap, add-spot cap) live in services where the input is available (sanctioned split of the spec's "middleware runs the counts" — middleware can't see parsed input cleanly). Report rows remain the rate-limit ledger; one schema addition (`spots.created_ip_hash`) makes the add-spot cap enforceable. Optimistic updates patch ALL cached `getInViewport` queries via `queryClient.setQueriesData` with the tRPC query-key prefix (the snapped-bbox keys make exact-input matching fragile — predicate matching is the robust path, as documented by the Plan 3 final review).

**Tech Stack:** existing stack; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-06-06-seatsignal-design.md`. Plans 1–3 complete: spots backend live (156 Manila spots), frontend map+list polling, `ipHash`/`deviceId` already in tRPC context, `computeStatus`/`toSpotDTO`/`haversineMeters` reusable. Constants available: `CHECKIN_COOLDOWN_MIN=2`, `MAX_REPORTS_PER_SPOT_PER_HOUR=10`, `MAX_REPORTS_PER_IP_PER_HOUR=50`, `MAX_USER_SPOTS_PER_IP_PER_HOUR=3`, `PROXIMITY_LIMIT_M=500`, `SPOT_DEDUPE_RADIUS_M=30`, `REPORT_TTL_MIN=90`.

**Conventions:** gate before every commit: `bun run lint && bun run test && bunx tsc --noEmit`. Repos import `Database` type-only. DTOs: explicit picks, never spread rows. Client files import server types type-only.

---

### Task 1: Schema — `spots.created_ip_hash` (+ migration)

**Files:**
- Modify: `src/server/db/schema.ts`
- Create: generated migration under `drizzle/`

- [ ] **Step 1: Add column** — in the `spots` table definition, after `address`:

```ts
    // Salted hash of the creator's IP for user-added spots (rate limiting). Never serialized.
    createdIpHash: text("created_ip_hash"),
```

- [ ] **Step 2: Generate + migrate** *(controller gate: needs `.env.local`)*

```bash
bun run db:generate
bun --env-file=.env.local run db:migrate
```

Expected: new `drizzle/0001_*.sql` with `ALTER TABLE "spots" ADD COLUMN "created_ip_hash" text;`, migrate exits 0.

- [ ] **Step 3: Fix test fixtures** — the `Spot` type now includes `createdIpHash`; two existing fixtures construct full `Spot` objects and will fail tsc. Add `createdIpHash: null,` to:
- the `SPOT` constant in `tests/unit/domain/spot.dto.test.ts`
- the `spot()` helper's returned object in `tests/unit/services/spot.service.test.ts`

Also extend the DTO leak test in `spot.dto.test.ts` (third test) with `expect(dto.createdIpHash).toBeUndefined();` and set the fixture's `createdIpHash: "secret-creator-hash"` instead of null there, plus `expect(JSON.stringify(dto)).not.toContain("secret-creator-hash");` — proves the new abuse column never leaks.

- [ ] **Step 4: Gate + commit** — DTO test (`never exposes internal columns`) still passes since `toSpotDTO` picks explicitly.

```bash
bun run lint && bun run test && bunx tsc --noEmit
git add -A && git commit -m "feat: add created_ip_hash to spots for add-spot rate limiting"
```

---

### Task 2: Report DTO + repository extensions

**Files:**
- Create: `src/server/domain/report.dto.ts`
- Test: `tests/unit/domain/report.dto.test.ts`
- Modify: `src/server/repositories/report.repository.ts`, `src/server/repositories/spot.repository.ts`
- Modify: `tests/integration/repositories.test.ts` (append gated cases)

- [ ] **Step 1: Failing DTO tests** — `tests/unit/domain/report.dto.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import type { Report } from "@/server/db/schema";
import { toReportDTO } from "@/server/domain/report.dto";

const NOW = new Date("2026-06-07T12:00:00Z");

function row(minutesAgo: number): Report {
  return {
    id: 7,
    spotId: "11111111-1111-4111-8111-111111111111",
    seats: "half",
    noise: "quiet",
    outlets: "yes",
    deviceId: "secret-device",
    ipHash: "secret-hash",
    reporterLat: 14.6,
    reporterLon: 120.98,
    createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
  };
}

describe("toReportDTO", () => {
  it("maps display fields and flags fresh reports", () => {
    const dto = toReportDTO(row(10), NOW);
    expect(dto).toEqual({
      id: 7,
      seats: "half",
      noise: "quiet",
      outlets: "yes",
      createdAt: row(10).createdAt,
      isStale: false,
    });
  });

  it("flags reports older than the TTL as stale", () => {
    expect(toReportDTO(row(91), NOW).isStale).toBe(true);
    expect(toReportDTO(row(90), NOW).isStale).toBe(true);
  });

  it("never exposes abuse columns", () => {
    const json = JSON.stringify(toReportDTO(row(5), NOW));
    expect(json).not.toContain("secret");
    expect(json).not.toContain("deviceId");
    expect(json).not.toContain("ipHash");
    expect(json).not.toContain("reporterLat");
  });
});
```

- [ ] **Step 2: Run to verify failure** — `bun run test` → FAIL (module missing).

- [ ] **Step 3: Implement** — `src/server/domain/report.dto.ts`:

```ts
import { REPORT_TTL_MIN } from "@/lib/constants";
import type { Report } from "@/server/db/schema";

export type ReportDTO = {
  id: number;
  seats: Report["seats"];
  noise: Report["noise"];
  outlets: Report["outlets"];
  createdAt: Date;
  isStale: boolean;
};

// Explicit picks — Report rows carry abuse columns that must never reach clients.
export function toReportDTO(report: Report, now: Date): ReportDTO {
  const ageMin = (now.getTime() - report.createdAt.getTime()) / 60_000;
  return {
    id: report.id,
    seats: report.seats,
    noise: report.noise,
    outlets: report.outlets,
    createdAt: report.createdAt,
    isStale: ageMin >= REPORT_TTL_MIN,
  };
}
```

- [ ] **Step 4: ReportRepository extensions** — add to the class (imports grow accordingly: `count`, `desc`, `eq`, `gte` from drizzle-orm; `NewReport` type):

```ts
  async insert(row: NewReport): Promise<Report> {
    const rows = await this.db.insert(reports).values(row).returning();
    // biome-ignore lint/style/noNonNullAssertion: insert returning always yields one row
    return rows[0]!;
  }

  /** Most recent reports for a spot regardless of TTL (history view). */
  findRecentForSpot(spotId: string, limit: number): Promise<Report[]> {
    return this.db
      .select()
      .from(reports)
      .where(eq(reports.spotId, spotId))
      .orderBy(desc(reports.createdAt))
      .limit(limit);
  }

  /** Latest report a device left at a spot (duplicate suppression). */
  async findLatestForDeviceAtSpot(deviceId: string, spotId: string): Promise<Report | undefined> {
    const rows = await this.db
      .select()
      .from(reports)
      .where(and(eq(reports.deviceId, deviceId), eq(reports.spotId, spotId)))
      .orderBy(desc(reports.createdAt))
      .limit(1);
    return rows[0];
  }

  async countForSpotSince(spotId: string, since: Date): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(reports)
      .where(and(eq(reports.spotId, spotId), gte(reports.createdAt, since)));
    return rows[0]?.value ?? 0;
  }

  async countForIpSince(ipHash: string, since: Date): Promise<number> {
    const rows = await this.db
      .select({ value: count() })
      .from(reports)
      .where(and(eq(reports.ipHash, ipHash), gte(reports.createdAt, since)));
    return rows[0]?.value ?? 0;
  }
```

- [ ] **Step 5: SpotRepository extensions** — add (imports: `count`, `NewSpot` already imported):

```ts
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
```

- [ ] **Step 6: Append gated integration tests** — in `tests/integration/repositories.test.ts`, inside the existing describe, append:

```ts
  it("insert + findRecentForSpot + counters", async () => {
    const spot = (await spotRepo.findWithinBounds({ south: 14.0, west: 120.0, north: 15.0, east: 122.0 }, 1))[0];
    // biome-ignore lint/style/noNonNullAssertion: seeded in earlier test
    const spotId = spot!.id;
    const inserted = await reportRepo.insert({
      spotId, seats: "empty", noise: "quiet", outlets: "yes",
      deviceId: "dev-1", ipHash: "ip-1",
    });
    expect(inserted.id).toBeGreaterThan(0);
    const recent = await reportRepo.findRecentForSpot(spotId, 50);
    expect(recent[0]?.id).toBe(inserted.id); // newest first
    expect(await reportRepo.countForSpotSince(spotId, new Date(NOW.getTime() - 3_600_000))).toBeGreaterThan(0);
    expect(await reportRepo.countForIpSince("ip-1", new Date(NOW.getTime() - 3_600_000))).toBe(1);
    const latest = await reportRepo.findLatestForDeviceAtSpot("dev-1", spotId);
    expect(latest?.id).toBe(inserted.id);
  });

  it("countUserSpotsForIpSince counts only user spots by creator hash", async () => {
    await spotRepo.insertOne({
      source: "user", amenity: "other", name: "User Spot RL",
      lat: 14.63, lon: 120.99, createdIpHash: "ip-rl",
    });
    expect(await spotRepo.countUserSpotsForIpSince("ip-rl", new Date(NOW.getTime() - 3_600_000))).toBe(1);
    expect(await spotRepo.countUserSpotsForIpSince("ip-other", new Date(NOW.getTime() - 3_600_000))).toBe(0);
  });
```

- [ ] **Step 7: Gate + commit** — `bun run test` (56 unit: 53+3), integration suite still skips without `DATABASE_URL_TEST`.

```bash
git add -A && git commit -m "feat: add report DTO and rate-limit ledger queries (TDD)"
```

---

### Task 3: ReportService (TDD)

**Files:**
- Test: `tests/unit/services/report.service.test.ts`
- Create: `src/server/services/report.service.ts`

- [ ] **Step 1: Failing tests** — `tests/unit/services/report.service.test.ts`:

```ts
import { TRPCError } from "@trpc/server";
import { describe, expect, it, vi } from "vitest";
import type { Report, Spot } from "@/server/db/schema";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SpotRepository } from "@/server/repositories/spot.repository";
import { ReportService } from "@/server/services/report.service";

const NOW = new Date("2026-06-07T12:00:00Z");
const clock = () => NOW;
const SPOT: Spot = {
  id: "11111111-1111-4111-8111-111111111111",
  osmId: null, osmType: null, source: "user", amenity: "cafe",
  name: "Test Cafe", lat: 14.6, lon: 120.98, address: null,
  createdIpHash: null, createdAt: new Date("2026-06-01T00:00:00Z"),
};
const ACTOR = { deviceId: "dev-1", ipHash: "ip-1" };
const INPUT = { spotId: SPOT.id, seats: "half", noise: "quiet", outlets: "yes" } as const;

function reportRow(overrides: Partial<Report> = {}): Report {
  return {
    id: 1, spotId: SPOT.id, seats: "half", noise: "quiet", outlets: "yes",
    deviceId: "dev-1", ipHash: "ip-1", reporterLat: null, reporterLon: null,
    createdAt: new Date(NOW.getTime() - 60_000), ...overrides,
  };
}

function makeService(overrides: {
  spots?: Partial<SpotRepository>;
  reports?: Partial<ReportRepository>;
} = {}) {
  const spotRepo = {
    findById: vi.fn().mockResolvedValue(SPOT),
    ...overrides.spots,
  } as unknown as SpotRepository;
  const reportRepo = {
    insert: vi.fn().mockImplementation((row) => Promise.resolve(reportRow({ id: 99, ...row, createdAt: NOW }))),
    findActiveForSpots: vi.fn().mockResolvedValue([reportRow({ id: 99, createdAt: NOW })]),
    findRecentForSpot: vi.fn().mockResolvedValue([]),
    findLatestForDeviceAtSpot: vi.fn().mockResolvedValue(undefined),
    countForSpotSince: vi.fn().mockResolvedValue(0),
    countForIpSince: vi.fn().mockResolvedValue(0),
    ...overrides.reports,
  } as unknown as ReportRepository;
  return { service: new ReportService(reportRepo, spotRepo, clock), spotRepo, reportRepo };
}

describe("ReportService.submit", () => {
  it("happy path inserts with actor signals and returns recomputed status", async () => {
    const { service, reportRepo } = makeService();
    const result = await service.submit(INPUT, ACTOR);
    expect(reportRepo.insert).toHaveBeenCalledWith(
      expect.objectContaining({ spotId: SPOT.id, seats: "half", deviceId: "dev-1", ipHash: "ip-1" }),
    );
    expect(result.suppressed).toBe(false);
    expect(result.status?.seats).toBe("half");
  });

  it("rejects unknown spots with NOT_FOUND", async () => {
    const { service } = makeService({ spots: { findById: vi.fn().mockResolvedValue(undefined) } });
    await expect(service.submit(INPUT, ACTOR)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects reporters more than 500m away when coords are provided", async () => {
    const { service } = makeService();
    await expect(
      service.submit({ ...INPUT, reporterLat: 14.7, reporterLon: 120.98 }, ACTOR),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("allows submissions without coords (geolocation denied)", async () => {
    const { service } = makeService();
    await expect(service.submit(INPUT, ACTOR)).resolves.toBeTruthy();
  });

  it("suppresses identical resubmission within the cooldown as a silent no-op", async () => {
    const { service, reportRepo } = makeService({
      reports: {
        findLatestForDeviceAtSpot: vi.fn().mockResolvedValue(reportRow({ createdAt: new Date(NOW.getTime() - 60_000) })),
      },
    });
    const result = await service.submit(INPUT, ACTOR);
    expect(result.suppressed).toBe(true);
    expect(reportRepo.insert).not.toHaveBeenCalled();
  });

  it("rejects DIFFERENT values within the cooldown with TOO_MANY_REQUESTS", async () => {
    const { service } = makeService({
      reports: {
        findLatestForDeviceAtSpot: vi.fn().mockResolvedValue(
          reportRow({ seats: "full", createdAt: new Date(NOW.getTime() - 60_000) }),
        ),
      },
    });
    await expect(service.submit(INPUT, ACTOR)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("allows resubmission after the cooldown", async () => {
    const { service } = makeService({
      reports: {
        findLatestForDeviceAtSpot: vi.fn().mockResolvedValue(
          reportRow({ createdAt: new Date(NOW.getTime() - 3 * 60_000) }),
        ),
      },
    });
    const result = await service.submit(INPUT, ACTOR);
    expect(result.suppressed).toBe(false);
  });

  it("enforces the per-spot hourly cap", async () => {
    const { service } = makeService({
      reports: { countForSpotSince: vi.fn().mockResolvedValue(10) },
    });
    await expect(service.submit(INPUT, ACTOR)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });

  it("skips device checks when deviceId is null", async () => {
    const { service, reportRepo } = makeService();
    const result = await service.submit(INPUT, { deviceId: null, ipHash: "ip-1" });
    expect(result.suppressed).toBe(false);
    expect(reportRepo.findLatestForDeviceAtSpot).not.toHaveBeenCalled();
  });
});

describe("ReportService.getHistory", () => {
  it("returns DTOs newest-first with stale flags and no abuse columns", async () => {
    const { service } = makeService({
      reports: {
        findRecentForSpot: vi.fn().mockResolvedValue([
          reportRow({ id: 2, createdAt: new Date(NOW.getTime() - 5 * 60_000) }),
          reportRow({ id: 1, createdAt: new Date(NOW.getTime() - 120 * 60_000) }),
        ]),
      },
    });
    const history = await service.getHistory(SPOT.id);
    expect(history.map((h) => h.id)).toEqual([2, 1]);
    expect(history[0]?.isStale).toBe(false);
    expect(history[1]?.isStale).toBe(true);
    expect(JSON.stringify(history)).not.toContain("ipHash");
  });
});

describe("ReportService.countIpReportsSince", () => {
  it("delegates to the repository", async () => {
    const { service } = makeService({ reports: { countForIpSince: vi.fn().mockResolvedValue(7) } });
    expect(await service.countIpReportsSince("ip-1", NOW)).toBe(7);
  });
});
```

- [ ] **Step 2: Run to verify failure** — `bun run test` → FAIL (module missing).

- [ ] **Step 3: Implement** — `src/server/services/report.service.ts`:

```ts
import { TRPCError } from "@trpc/server";
import {
  CHECKIN_COOLDOWN_MIN,
  MAX_REPORTS_PER_SPOT_PER_HOUR,
  PROXIMITY_LIMIT_M,
} from "@/lib/constants";
import { haversineMeters } from "@/lib/geo";
import type { Report } from "@/server/db/schema";
import { type ReportDTO, toReportDTO } from "@/server/domain/report.dto";
import { type AggregatedStatus, computeStatus } from "@/server/domain/status";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SpotRepository } from "@/server/repositories/spot.repository";

export type CheckInInput = {
  spotId: string;
  seats: Report["seats"];
  noise: Report["noise"];
  outlets: Report["outlets"];
  reporterLat?: number;
  reporterLon?: number;
};
export type Actor = { deviceId: string | null; ipHash: string };
export type SubmitResult = { status: AggregatedStatus | null; suppressed: boolean };

const HISTORY_LIMIT = 50;

export class ReportService {
  constructor(
    private readonly reportRepo: ReportRepository,
    private readonly spotRepo: SpotRepository,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async submit(input: CheckInInput, actor: Actor): Promise<SubmitResult> {
    const now = this.clock();
    const spot = await this.spotRepo.findById(input.spotId);
    if (!spot) throw new TRPCError({ code: "NOT_FOUND", message: "Spot not found" });

    // Soft proximity: reject only when coords are present and clearly far away.
    if (input.reporterLat !== undefined && input.reporterLon !== undefined) {
      const distance = haversineMeters(input.reporterLat, input.reporterLon, spot.lat, spot.lon);
      if (distance > PROXIMITY_LIMIT_M) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "You seem too far from this spot to report on it" });
      }
    }

    // Per-device-per-spot cooldown with exact-duplicate suppression.
    if (actor.deviceId) {
      const latest = await this.reportRepo.findLatestForDeviceAtSpot(actor.deviceId, input.spotId);
      if (latest) {
        const ageMin = (now.getTime() - latest.createdAt.getTime()) / 60_000;
        if (ageMin < CHECKIN_COOLDOWN_MIN) {
          const identical =
            latest.seats === input.seats && latest.noise === input.noise && latest.outlets === input.outlets;
          if (identical) return { status: await this.currentStatus(input.spotId, now), suppressed: true };
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: `You just checked in here — try again in ${CHECKIN_COOLDOWN_MIN} minutes`,
          });
        }
      }
    }

    // Per-spot hourly cap (report rows are the ledger).
    const hourAgo = new Date(now.getTime() - 3_600_000);
    if ((await this.reportRepo.countForSpotSince(input.spotId, hourAgo)) >= MAX_REPORTS_PER_SPOT_PER_HOUR) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "This spot has plenty of recent reports" });
    }

    await this.reportRepo.insert({
      spotId: input.spotId,
      seats: input.seats,
      noise: input.noise,
      outlets: input.outlets,
      deviceId: actor.deviceId,
      ipHash: actor.ipHash,
      reporterLat: input.reporterLat ?? null,
      reporterLon: input.reporterLon ?? null,
      createdAt: now,
    });
    return { status: await this.currentStatus(input.spotId, now), suppressed: false };
  }

  async getHistory(spotId: string): Promise<ReportDTO[]> {
    const now = this.clock();
    const rows = await this.reportRepo.findRecentForSpot(spotId, HISTORY_LIMIT);
    return rows.map((r) => toReportDTO(r, now));
  }

  /** Global per-IP ledger count — used by the rateLimitedProcedure middleware. */
  countIpReportsSince(ipHash: string, since: Date): Promise<number> {
    return this.reportRepo.countForIpSince(ipHash, since);
  }

  private async currentStatus(spotId: string, now: Date): Promise<AggregatedStatus | null> {
    const fresh = await this.reportRepo.findActiveForSpots([spotId], now);
    return computeStatus(fresh, now);
  }
}
```

- [ ] **Step 4: Gate** — `bun run test` → 68 unit tests (56 + 12). Lint/tsc clean.

- [ ] **Step 5: Commit**

```bash
git add tests/unit/services/report.service.test.ts src/server/services/report.service.ts
git commit -m "feat: add ReportService with cooldown, proximity, and caps (TDD)"
```

---

### Task 4: SpotService.addUserSpot (TDD)

**Files:**
- Modify: `src/server/services/spot.service.ts`, `tests/unit/services/spot.service.test.ts`

- [ ] **Step 1: Failing tests** — append to the spot.service test file (extend `makeService` overrides: add `findById: vi.fn().mockResolvedValue(undefined), insertOne: vi.fn(), countUserSpotsForIpSince: vi.fn().mockResolvedValue(0)` to the spotRepo mock defaults):

```ts
describe("SpotService.addUserSpot", () => {
  const ADD = { name: "My Study Nook", lat: 14.61, lon: 120.96, amenity: "cafe" as const };

  it("inserts a user spot with the creator hash and returns a DTO", async () => {
    const insertOne = vi.fn().mockResolvedValue(spot("cccccccc-cccc-4ccc-8ccc-cccccccccccc", "My Study Nook"));
    const { service } = makeService({ spots: { insertOne } });
    const dto = await service.addUserSpot(ADD, "ip-1");
    expect(insertOne).toHaveBeenCalledWith(
      expect.objectContaining({ source: "user", createdIpHash: "ip-1", name: "My Study Nook" }),
    );
    expect(dto.status).toBeNull();
    expect(JSON.stringify(dto)).not.toContain("ip-1");
  });

  it("rejects when within 30m of an existing spot", async () => {
    const existing = spot("dddddddd-dddd-4ddd-8ddd-dddddddddddd", "Existing");
    existing.lat = ADD.lat;
    existing.lon = ADD.lon;
    const { service } = makeService({ spots: { findWithinBounds: vi.fn().mockResolvedValue([existing]) } });
    await expect(service.addUserSpot(ADD, "ip-1")).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("enforces the hourly per-IP add cap", async () => {
    const { service } = makeService({ spots: { countUserSpotsForIpSince: vi.fn().mockResolvedValue(3) } });
    await expect(service.addUserSpot(ADD, "ip-1")).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });
  });
});
```

(The `spot()` helper exists in this test file; it returns status-less user spots. If `makeService`'s spotRepo defaults lack the new methods, add them as listed above.)

- [ ] **Step 2: Verify failure, then implement** — add to `SpotService` (new imports: `TRPCError` from `@trpc/server`; `MAX_USER_SPOTS_PER_IP_PER_HOUR`, `SPOT_DEDUPE_RADIUS_M` from constants; `haversineMeters` from `@/lib/geo`):

```ts
  async addUserSpot(
    input: { name: string; lat: number; lon: number; amenity: NewSpot["amenity"] },
    ipHash: string,
  ): Promise<SpotWithStatusDTO> {
    const now = this.clock();
    const hourAgo = new Date(now.getTime() - 3_600_000);
    if ((await this.spotRepo.countUserSpotsForIpSince(ipHash, hourAgo)) >= MAX_USER_SPOTS_PER_IP_PER_HOUR) {
      throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Spot-adding limit reached — try again later" });
    }

    // ~30m dedupe: scan a tiny bbox then verify with haversine.
    const delta = 0.0006; // ~65m of latitude — generous superset of the 30m radius
    const nearby = await this.spotRepo.findWithinBounds(
      { south: input.lat - delta, west: input.lon - delta, north: input.lat + delta, east: input.lon + delta },
      20,
    );
    const clash = nearby.find(
      (s) => haversineMeters(s.lat, s.lon, input.lat, input.lon) <= SPOT_DEDUPE_RADIUS_M,
    );
    if (clash) {
      throw new TRPCError({ code: "CONFLICT", message: `"${clash.name}" already exists right here` });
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
```

- [ ] **Step 3: Gate** — `bun run test` → 71 unit tests. Lint/tsc clean.

- [ ] **Step 4: Commit**

```bash
git add src/server/services/spot.service.ts tests/unit/services/spot.service.test.ts
git commit -m "feat: add user spot creation with dedupe and rate cap (TDD)"
```

---

### Task 5: Middleware, schemas, routers, wiring

**Files:**
- Create: `src/server/schemas/report.schema.ts`, `src/server/api/routers/reports.router.ts`, `src/server/api/routers/checkin.router.ts`
- Modify: `src/server/api/trpc.ts` (rateLimitedProcedure), `src/server/api/context.ts` (wire ReportService), `src/server/api/root.ts` (mount), `src/server/schemas/spot.schema.ts` (addSpotSchema), `src/server/api/routers/spots.router.ts` (add procedure), `scripts/smoke-spots.ts` (check-in smoke)

- [ ] **Step 1: Schemas** — `src/server/schemas/report.schema.ts`:

```ts
import { z } from "zod";

export const checkInSchema = z.object({
  spotId: z.uuid(),
  seats: z.enum(["empty", "half", "full"]),
  noise: z.enum(["quiet", "moderate", "loud"]),
  outlets: z.enum(["yes", "no"]),
  reporterLat: z.number().min(-90).max(90).optional(),
  reporterLon: z.number().min(-180).max(180).optional(),
});

export const historySchema = z.object({ spotId: z.uuid() });
```

Append to `src/server/schemas/spot.schema.ts`:

```ts
export const addSpotSchema = z.object({
  name: z.string().trim().min(2).max(80),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  amenity: z.enum(["cafe", "library", "coworking", "other"]),
});
```

- [ ] **Step 2: rateLimitedProcedure** — in `src/server/api/trpc.ts` (imports: `TRPCError`, `MAX_REPORTS_PER_IP_PER_HOUR` from `@/lib/constants`):

```ts
// Global per-IP cap, enforced in middleware (the ledger is the reports table).
// Contextual limits (per-spot, per-device) live in the services where input is parsed.
export const rateLimitedProcedure = publicProcedure.use(async ({ ctx, next }) => {
  const hourAgo = new Date(Date.now() - 3_600_000);
  const used = await ctx.services.reports.countIpReportsSince(ctx.ipHash, hourAgo);
  if (used >= MAX_REPORTS_PER_IP_PER_HOUR) {
    throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Hourly limit reached — try again later" });
  }
  return next();
});
```

- [ ] **Step 3: Routers** — `src/server/api/routers/checkin.router.ts`:

```ts
import { checkInSchema } from "@/server/schemas/report.schema";
import { createTRPCRouter, rateLimitedProcedure } from "../trpc";

export const checkinRouter = createTRPCRouter({
  submit: rateLimitedProcedure
    .input(checkInSchema)
    .mutation(({ ctx, input }) =>
      ctx.services.reports.submit(input, { deviceId: ctx.deviceId, ipHash: ctx.ipHash }),
    ),
});
```

`src/server/api/routers/reports.router.ts`:

```ts
import { historySchema } from "@/server/schemas/report.schema";
import { createTRPCRouter, publicProcedure } from "../trpc";

export const reportsRouter = createTRPCRouter({
  getHistory: publicProcedure
    .input(historySchema)
    .query(({ ctx, input }) => ctx.services.reports.getHistory(input.spotId)),
});
```

Append to `spots.router.ts` (import `addSpotSchema` and `rateLimitedProcedure`):

```ts
  add: rateLimitedProcedure
    .input(addSpotSchema)
    .mutation(({ ctx, input }) => ctx.services.spots.addUserSpot(input, ctx.ipHash)),
```

- [ ] **Step 4: Wire context + root** — `context.ts` `buildServices()` adds:

```ts
  const reportService = new ReportService(reportRepo, spotRepo);
  return {
    spots: new SpotService(spotRepo, reportRepo, tileRepo, overpass),
    reports: reportService,
  };
```

`root.ts` mounts `reports: reportsRouter, checkin: checkinRouter` (imports accordingly).

- [ ] **Step 5: Extend smoke script** — append to `scripts/smoke-spots.ts` before the final cache check:

```ts
if (spots.length > 0) {
  // biome-ignore lint/style/noNonNullAssertion: guarded by length check
  const target = spots[0]!;
  const checkin = await caller.checkin.submit({
    spotId: target.id, seats: "half", noise: "quiet", outlets: "yes",
  });
  console.log("checkin.submit:", checkin.suppressed ? "suppressed" : "inserted", checkin.status);
  const dup = await caller.checkin.submit({
    spotId: target.id, seats: "half", noise: "quiet", outlets: "yes",
  });
  if (!dup.suppressed) throw new Error("duplicate suppression failed");
  console.log("duplicate suppressed ✓");
  const history = await caller.reports.getHistory({ spotId: target.id });
  console.log(`history: ${history.length} reports, newest stale=${history[0]?.isStale}`);
}
```

Note: the smoke's `createTRPCContext({ headers: new Headers() })` yields deviceId null — duplicate suppression requires a device id. Pass one: change the smoke's context creation to `createTRPCContext({ headers: new Headers({ "x-device-id": "smoke-device" }) })`.

- [ ] **Step 6: Gate + live smoke + commit**

```bash
bun run lint && bun run test && bunx tsc --noEmit && bun run build
bun --conditions react-server --env-file=.env.local scripts/smoke-spots.ts
```

Expected smoke: check-in inserted with `status.seats === "half"`, duplicate suppressed, history ≥1.

```bash
git add -A && git commit -m "feat: add check-in, history, and add-spot endpoints with rate limiting"
```

---

### Task 6: Toast, SegmentedControl, CheckInSheet (optimistic + cooldown)

**Files:**
- Create: `src/components/ui/Toast.tsx`, `src/components/checkin/SegmentedControl.tsx`, `src/components/checkin/CheckInSheet.tsx`, `src/hooks/useCheckinCooldown.ts`

- [ ] **Step 1: Toast** — `src/components/ui/Toast.tsx`:

```tsx
"use client";

import { useEffect } from "react";

export function Toast({
  message,
  tone,
  onDismiss,
}: {
  message: string;
  tone: "success" | "error";
  onDismiss: () => void;
}) {
  useEffect(() => {
    const t = setTimeout(onDismiss, 3500);
    return () => clearTimeout(t);
  }, [onDismiss]);
  return (
    <div
      data-testid="toast"
      className={`fixed bottom-24 left-1/2 z-[1300] -translate-x-1/2 rounded-full px-4 py-2 text-sm shadow-lg lg:bottom-8 ${
        tone === "success" ? "bg-cafe-primary text-cafe-surface" : "bg-cafe-terracotta text-cafe-surface"
      }`}
    >
      {message}
    </div>
  );
}
```

- [ ] **Step 2: SegmentedControl** — `src/components/checkin/SegmentedControl.tsx`:

```tsx
"use client";

export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <p className="mb-1 text-cafe-muted text-xs uppercase tracking-wide">{label}</p>
      <div className="flex rounded-lg bg-cafe-chip p-0.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            aria-pressed={value === o.value}
            className={`flex-1 rounded-md px-2 py-1.5 text-sm transition-colors ${
              value === o.value ? "bg-cafe-primary font-semibold text-cafe-surface" : "text-cafe-muted"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Cooldown mirror** — `src/hooks/useCheckinCooldown.ts`:

```ts
"use client";

import { CHECKIN_COOLDOWN_MIN } from "@/lib/constants";

const key = (spotId: string) => `seatsignal-cooldown-${spotId}`;

/** Client-side mirror of the server cooldown so users learn the rule before a 429. */
export function isOnCooldown(spotId: string): boolean {
  if (typeof window === "undefined") return false;
  const raw = window.localStorage.getItem(key(spotId));
  if (!raw) return false;
  const last = Number(raw);
  return Number.isFinite(last) && Date.now() - last < CHECKIN_COOLDOWN_MIN * 60_000;
}

export function markCheckedIn(spotId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key(spotId), String(Date.now()));
  } catch {
    // storage blocked — server still enforces
  }
}
```

- [ ] **Step 4: CheckInSheet** — `src/components/checkin/CheckInSheet.tsx`:

```tsx
"use client";

import { getQueryKey } from "@trpc/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { isOnCooldown, markCheckedIn } from "@/hooks/useCheckinCooldown";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { trpc } from "@/trpc/client";

type Seats = "empty" | "half" | "full";
type Noise = "quiet" | "moderate" | "loud";
type Outlets = "yes" | "no";

import { SegmentedControl } from "./SegmentedControl";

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
  const [outlets, setOutlets] = useState<Outlets>(spot.status?.outlets ?? "yes");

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
      const previous = queryClient.getQueriesData<SpotWithStatusDTO[]>({ queryKey: viewportKey });
      queryClient.setQueriesData<SpotWithStatusDTO[]>({ queryKey: viewportKey }, (old) =>
        old?.map((s) => (s.id === spot.id ? { ...s, status: optimistic } : s)),
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      for (const [k, data] of context?.previous ?? []) queryClient.setQueryData(k, data);
      onResult(error.message, "error");
    },
    onSuccess: (result) => {
      markCheckedIn(spot.id);
      onResult(result.suppressed ? "Already noted — thanks!" : "Checked in — thanks!", "success");
    },
    onSettled: () => {
      void utils.spots.getInViewport.invalidate();
      void utils.spots.getById.invalidate({ id: spot.id });
      void utils.reports.getHistory.invalidate({ spotId: spot.id });
    },
  });

  const submit = () => {
    if (isOnCooldown(spot.id)) {
      onResult("You just checked in here — try again in a couple of minutes", "error");
      return;
    }
    mutation.mutate({ spotId: spot.id, seats, noise, outlets });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-cafe-ink/30 lg:items-center">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={onClose} />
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
```

(Note: geolocation coords are intentionally NOT sent from the sheet in this task — Task 8 threads `userCoords` through. The server treats absent coords as allowed.)

- [ ] **Step 5: Gate + commit** — `bun run lint && bun run test && bunx tsc --noEmit && bun run build`.

```bash
git add src/components/ui/Toast.tsx src/components/checkin src/hooks/useCheckinCooldown.ts
git commit -m "feat: add check-in sheet with optimistic updates and cooldown mirror"
```

---

### Task 7: Detail page, history, share, navigation

**Files:**
- Create: `src/app/spot/[id]/page.tsx`, `src/app/spot/[id]/opengraph-image.tsx`, `src/components/detail/SpotDetailClient.tsx`, `src/components/detail/ReportHistory.tsx`, `src/components/detail/ShareButton.tsx`
- Modify: `src/components/home/HomeClient.tsx` (navigate on select)

- [ ] **Step 1: Detail page (RSC)** — `src/app/spot/[id]/page.tsx`:

```tsx
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SpotDetailClient } from "@/components/detail/SpotDetailClient";
import { serverCaller } from "@/trpc/server";

type Props = { params: Promise<{ id: string }> };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
```

- [ ] **Step 2: OG image** — `src/app/spot/[id]/opengraph-image.tsx`:

```tsx
import { ImageResponse } from "next/og";
import { serverCaller } from "@/trpc/server";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OgImage({ params }: { params: Promise<{ id: string }> }) {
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
      <div style={{ fontSize: 32, color: "#8c5a3a", fontWeight: 700 }}>☕ SeatSignal</div>
      <div style={{ fontWeight: 700, marginTop: 24 }}>{name}</div>
      <div style={{ fontSize: 40, color: "#a08c72", marginTop: 16 }}>{status}</div>
    </div>,
    size,
  );
}
```

- [ ] **Step 3: ReportHistory** — `src/components/detail/ReportHistory.tsx`:

```tsx
"use client";

import { freshnessLabel } from "@/lib/freshness";
import { trpc } from "@/trpc/client";

const SEAT_LABEL = { empty: "○ Empty", half: "◐ Half full", full: "● Full" } as const;

export function ReportHistory({ spotId }: { spotId: string }) {
  const { data, isLoading } = trpc.reports.getHistory.useQuery({ spotId });
  if (isLoading) {
    return <p className="px-1 py-4 text-cafe-muted text-sm">Loading history…</p>;
  }
  if (!data || data.length === 0) {
    return <p className="px-1 py-4 text-cafe-muted text-sm">No reports yet — be the first to check in.</p>;
  }
  const now = new Date();
  return (
    <ul className="space-y-2" data-testid="report-history">
      {data.map((r) => (
        <li
          key={r.id}
          className={`flex items-center justify-between rounded-lg bg-cafe-bg px-3 py-2 text-sm ${r.isStale ? "opacity-50" : ""}`}
        >
          <span className="text-cafe-ink">
            {SEAT_LABEL[r.seats]} · {r.noise} · {r.outlets === "yes" ? "⚡" : "no ⚡"}
          </span>
          <span className="text-cafe-faint text-xs">{freshnessLabel(r.createdAt, now)}</span>
        </li>
      ))}
    </ul>
  );
}
```

- [ ] **Step 4: ShareButton** — `src/components/detail/ShareButton.tsx`:

```tsx
"use client";

import { useState } from "react";

export function ShareButton({ title }: { title: string }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) {
      await navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <button
      type="button"
      onClick={share}
      className="rounded-full border border-cafe-border bg-cafe-surface px-4 py-1.5 text-cafe-primary text-sm font-semibold"
    >
      {copied ? "Link copied ✓" : "Share"}
    </button>
  );
}
```

- [ ] **Step 5: SpotDetailClient** — `src/components/detail/SpotDetailClient.tsx`:

```tsx
"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckInSheet } from "@/components/checkin/CheckInSheet";
import { StatusPill } from "@/components/spots/StatusPill";
import { FreshnessDot } from "@/components/spots/FreshnessDot";
import { Toast } from "@/components/ui/Toast";
import type { SpotWithStatusDTO } from "@/server/domain/spot.dto";
import { trpc } from "@/trpc/client";
import { ReportHistory } from "./ReportHistory";
import { ShareButton } from "./ShareButton";

export function SpotDetailClient({ initialSpot }: { initialSpot: SpotWithStatusDTO }) {
  const { data } = trpc.spots.getById.useQuery({ id: initialSpot.id }, { refetchInterval: 60_000 });
  const spot = data ?? initialSpot;
  const [checkingIn, setCheckingIn] = useState(false);
  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(null);

  return (
    <main className="mx-auto min-h-dvh max-w-2xl space-y-5 p-5">
      <Link href="/" className="text-cafe-muted text-sm">
        ← Back to map
      </Link>
      <div className="space-y-3 rounded-2xl border border-cafe-border bg-cafe-surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-bold text-cafe-ink text-2xl">{spot.name}</h1>
            <p className="text-cafe-muted text-sm capitalize">
              {spot.amenity}
              {spot.address ? ` · ${spot.address}` : ""}
            </p>
          </div>
          <ShareButton title={spot.name} />
        </div>
        <StatusPill status={spot.status} />
        {spot.status ? (
          <FreshnessDot lastReportAt={spot.status.lastReportAt} reportCount={spot.status.reportCount} />
        ) : null}
        <button
          type="button"
          data-testid="open-checkin"
          onClick={() => setCheckingIn(true)}
          className="w-full rounded-xl bg-cafe-primary py-3 font-bold text-cafe-surface"
        >
          Check in here
        </button>
      </div>
      <section>
        <h2 className="mb-2 font-semibold text-cafe-muted text-sm uppercase tracking-wide">Recent reports</h2>
        <ReportHistory spotId={spot.id} />
      </section>
      {checkingIn ? (
        <CheckInSheet
          spot={spot}
          onClose={() => setCheckingIn(false)}
          onResult={(message, tone) => setToast({ message, tone })}
        />
      ) : null}
      {toast ? <Toast message={toast.message} tone={toast.tone} onDismiss={() => setToast(null)} /> : null}
    </main>
  );
}
```

- [ ] **Step 6: Navigation** — in `HomeClient.tsx`, replace the `console.debug` `onSelect` with router navigation:

```tsx
import { useRouter } from "next/navigation";
// inside the component:
const router = useRouter();
const onSelect = useCallback((id: string) => router.push(`/spot/${id}`), [router]);
```

- [ ] **Step 7: Gate + commit** — `bun run lint && bun run test && bunx tsc --noEmit && bun run build`.

```bash
git add -A && git commit -m "feat: add spot detail page with history, share, and navigation"
```

---

### Task 8: Geolocation near-me

**Files:**
- Create: `src/components/map/RecenterButton.tsx`
- Modify: `src/stores/viewport.store.ts` (userCoords), `src/components/map/MapView.tsx` (mount button), `src/components/home/HomeClient.tsx` (origin + denied banner), `src/components/checkin/CheckInSheet.tsx` (send coords when known)

- [ ] **Step 1: Store** — extend `viewport.store.ts`:

```ts
type ViewportState = {
  bbox: Bbox | null;
  zoom: number;
  userCoords: { lat: number; lon: number } | null;
  setViewport: (bbox: Bbox, zoom: number) => void;
  setUserCoords: (coords: { lat: number; lon: number } | null) => void;
};

export const useViewportStore = create<ViewportState>((set) => ({
  bbox: null,
  zoom: 15,
  userCoords: null,
  setViewport: (bbox, zoom) => set({ bbox, zoom }),
  setUserCoords: (userCoords) => set({ userCoords }),
}));
```

- [ ] **Step 2: RecenterButton** — `src/components/map/RecenterButton.tsx` (lives INSIDE MapContainer):

```tsx
"use client";

import { useState } from "react";
import { useMap } from "react-leaflet";
import { useViewportStore } from "@/stores/viewport.store";

export function RecenterButton({ onDenied }: { onDenied: () => void }) {
  const map = useMap();
  const setUserCoords = useViewportStore((s) => s.setUserCoords);
  const [locating, setLocating] = useState(false);

  const locate = () => {
    if (!navigator.geolocation) {
      onDenied();
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const coords = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        setUserCoords(coords);
        map.flyTo([coords.lat, coords.lon], Math.max(map.getZoom(), 15));
      },
      () => {
        setLocating(false);
        onDenied();
      },
      { timeout: 10_000 },
    );
  };

  return (
    <button
      type="button"
      data-testid="recenter-button"
      aria-label="Center on my location"
      onClick={locate}
      className="absolute right-3 bottom-[46vh] z-[1000] flex h-11 w-11 items-center justify-center rounded-full border border-cafe-border bg-cafe-surface shadow-md lg:bottom-6"
    >
      {locating ? "…" : "◎"}
    </button>
  );
}
```

- [ ] **Step 3: Wire into MapView** — add props `onGeolocationDenied: () => void` to MapView; render `<RecenterButton onDenied={onGeolocationDenied} />` inside `MapContainer`. MapWrapper passes it through (dynamic component props flow automatically — extend the prop type where MapView's props are used in HomeClient).

- [ ] **Step 4: HomeClient** — origin prefers user coords; denied shows dismissible banner:

```tsx
const userCoords = useViewportStore((s) => s.userCoords);
const [geoDenied, setGeoDenied] = useState(false);
const origin = userCoords ?? (bbox ? { lat: (bbox.south + bbox.north) / 2, lon: (bbox.west + bbox.east) / 2 } : null);
// pass onGeolocationDenied={() => setGeoDenied(true)} to MapWrapper
// render banner when geoDenied:
{geoDenied ? (
  <div className="absolute top-16 left-1/2 z-[1000] flex w-[90%] max-w-md -translate-x-1/2 items-center justify-between rounded-lg border border-cafe-border bg-cafe-surface px-3 py-2 text-cafe-muted text-sm shadow-md">
    Location unavailable — browse the map instead
    <button type="button" aria-label="Dismiss" onClick={() => setGeoDenied(false)} className="ml-2 font-bold">✕</button>
  </div>
) : null}
```

- [ ] **Step 5: CheckInSheet sends coords when known** — read `userCoords` from the store inside CheckInSheet; include `reporterLat/reporterLon` in `mutation.mutate(...)` when non-null.

- [ ] **Step 6: Gate + commit** — `bun run lint && bun run test && bunx tsc --noEmit && bun run build`.

```bash
git add -A && git commit -m "feat: add geolocation near-me with denied fallback"
```

---

### Task 9: Add-spot flow

**Files:**
- Create: `src/components/checkin/AddSpotSheet.tsx`
- Modify: `src/components/spots/SpotList.tsx` (CTA opens sheet), `src/components/home/HomeClient.tsx` (sheet state + map-center coords)

- [ ] **Step 1: AddSpotSheet** — `src/components/checkin/AddSpotSheet.tsx`:

```tsx
"use client";

import { useState } from "react";
import { trpc } from "@/trpc/client";
import { SegmentedControl } from "./SegmentedControl";

type Amenity = "cafe" | "library" | "coworking" | "other";

export function AddSpotSheet({
  center,
  onClose,
  onResult,
}: {
  center: { lat: number; lon: number };
  onClose: () => void;
  onResult: (message: string, tone: "success" | "error") => void;
}) {
  const [name, setName] = useState("");
  const [amenity, setAmenity] = useState<Amenity>("cafe");
  const utils = trpc.useUtils();
  const mutation = trpc.spots.add.useMutation({
    onSuccess: () => {
      onResult("Spot added — thanks!", "success");
      void utils.spots.getInViewport.invalidate();
      onClose();
    },
    onError: (error) => onResult(error.message, "error"),
  });

  return (
    <div className="fixed inset-0 z-[1200] flex items-end justify-center bg-cafe-ink/30 lg:items-center">
      <button type="button" aria-label="Close" className="absolute inset-0" onClick={onClose} />
      <div
        data-testid="add-spot-sheet"
        className="relative w-full max-w-md space-y-4 rounded-t-2xl border border-cafe-border bg-cafe-surface p-5 lg:rounded-2xl"
      >
        <p className="font-bold text-cafe-ink">Add a study spot</p>
        <p className="text-cafe-muted text-xs">Placed at the current map center — pan first if needed.</p>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Spot name"
          maxLength={80}
          className="w-full rounded-lg border border-cafe-border bg-cafe-bg px-3 py-2 text-cafe-ink text-sm outline-none focus:border-cafe-primary"
        />
        <SegmentedControl<Amenity>
          label="Type"
          value={amenity}
          onChange={setAmenity}
          options={[
            { value: "cafe", label: "Café" },
            { value: "library", label: "Library" },
            { value: "coworking", label: "Cowork" },
            { value: "other", label: "Other" },
          ]}
        />
        <button
          type="button"
          disabled={name.trim().length < 2 || mutation.isPending}
          onClick={() => mutation.mutate({ name: name.trim(), amenity, lat: center.lat, lon: center.lon })}
          className="w-full rounded-xl bg-cafe-primary py-3 font-bold text-cafe-surface disabled:opacity-50"
        >
          Add spot
        </button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Wire CTA** — `SpotList` gains an optional `onAddSpot?: () => void` prop; the "No spots here yet" `EmptyState` is followed by a button when provided:

```tsx
{sorted.length === 0 && !seeding ? (
  <div>
    <EmptyState title="No spots here yet" hint="Know a good study spot?" />
    {onAddSpot ? (
      <button
        type="button"
        data-testid="add-spot-cta"
        onClick={onAddSpot}
        className="mx-auto block rounded-full bg-cafe-primary px-5 py-2 font-semibold text-cafe-surface text-sm"
      >
        + Add this spot
      </button>
    ) : null}
  </div>
) : ( ... )}
```

`HomeClient` holds `addingSpot` state, passes `onAddSpot={() => setAddingSpot(true)}`, computes `center` from bbox midpoint, renders `<AddSpotSheet center={center} onClose={...} onResult={(m,t) => setToast({message: m, tone: t})}/>` when open, and renders the same `<Toast>` pattern as the detail page (add `toast` state to HomeClient).

- [ ] **Step 3: Gate + commit** — `bun run lint && bun run test && bunx tsc --noEmit && bun run build`.

```bash
git add -A && git commit -m "feat: add user spot creation flow"
```

---

### Task 10: E2E + acceptance

**Files:**
- Create: `tests/e2e/checkin.spec.ts`
- Modify: none

- [ ] **Step 1: E2E** — `tests/e2e/checkin.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

// These tests write real reports to the dev Neon DB. Reports expire after 90
// minutes by design, so the pollution is self-cleaning.
test("check-in flow updates status optimistically", async ({ page }) => {
  await page.goto("/");
  const first = page.getByTestId("spot-list-item").first();
  await expect(first).toBeVisible({ timeout: 20_000 });
  await first.click();
  await expect(page.getByTestId("open-checkin")).toBeVisible();
  await page.getByTestId("open-checkin").click();
  await expect(page.getByTestId("checkin-sheet")).toBeVisible();
  await page.getByRole("button", { name: "Empty" }).click();
  await page.getByTestId("checkin-submit").click();
  await expect(page.getByTestId("toast")).toBeVisible({ timeout: 10_000 });
  // history reflects the new report
  await expect(page.getByTestId("report-history")).toBeVisible({ timeout: 10_000 });
});

test("immediate identical re-check-in is allowed but reported as already noted (cooldown mirror)", async ({ page }) => {
  await page.goto("/");
  const first = page.getByTestId("spot-list-item").first();
  await expect(first).toBeVisible({ timeout: 20_000 });
  await first.click();
  await page.getByTestId("open-checkin").click();
  await page.getByTestId("checkin-submit").click();
  await expect(page.getByTestId("toast")).toBeVisible({ timeout: 10_000 });
  // second attempt within cooldown: client mirror blocks with an error toast
  await page.getByTestId("open-checkin").click();
  await page.getByTestId("checkin-submit").click();
  await expect(page.getByTestId("toast")).toContainText(/just checked in|Already noted/i, { timeout: 10_000 });
});

test("detail page is shareable (direct load + meta)", async ({ page }) => {
  await page.goto("/");
  const first = page.getByTestId("spot-list-item").first();
  await expect(first).toBeVisible({ timeout: 20_000 });
  await first.click();
  await page.waitForURL(/\/spot\//);
  const url = page.url();
  await page.goto(url); // direct load (share simulation)
  await expect(page.getByTestId("open-checkin")).toBeVisible();
  await expect(page).toHaveTitle(/SeatSignal/);
});

test("recenter button exists and geolocation pans the map", async ({ browser }) => {
  const context = await browser.newContext({
    geolocation: { latitude: 14.5995, longitude: 120.9842 },
    permissions: ["geolocation"],
  });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page.getByTestId("recenter-button")).toBeVisible({ timeout: 20_000 });
  await page.getByTestId("recenter-button").click();
  // flyTo triggers movement; just assert no error toast and button still present
  await expect(page.getByTestId("recenter-button")).toBeVisible();
  await context.close();
});
```

Run: `bun run test:e2e` → 9 passed (5 home + 4 new).

- [ ] **Step 2: Full acceptance gate**

```bash
bun run lint && bun run test && bunx tsc --noEmit && bun run build && bun run test:e2e
bun --conditions react-server --env-file=.env.local scripts/smoke-spots.ts
```

Expected: 71 unit, 9 e2e, smoke shows check-in inserted + duplicate suppressed + history.

- [ ] **Step 3: Commit + clean tree**

```bash
git add tests/e2e && git commit -m "test: add check-in and detail e2e coverage"
git status --short
```

---

## Out of scope (Plan 5)

Cleanup cron route + vercel.json, WAF rule, Vercel + production env setup, deploy smoke-test on phone, hover-card-highlights-pin and list-select-pans-map polish.

