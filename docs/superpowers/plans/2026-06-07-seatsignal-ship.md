# SeatSignal Ship Implementation Plan (Plan 5 of 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Production deploy on Vercel free tier: cleanup cron, hardening, docs, and a live phone-verified SeatSignal.

**Architecture:** A `MaintenanceService` (same OOP layering) wraps two new repo delete methods; a non-tRPC route handler (`/api/cron/cleanup`) authenticates via `Bearer CRON_SECRET` and is scheduled by `vercel.json` (daily 03:00 UTC — Hobby tier allows daily crons). Correctness never depends on the cron (reads are TTL-filtered); it is DB-bloat control. Deploy is GitHub → Vercel import with three human gates (repo push, Vercel project + env, WAF rule).

**Tech Stack:** existing; no new dependencies.

**Spec:** `docs/superpowers/specs/2026-06-06-seatsignal-design.md` (env/deploy + abuse sections). Plans 1–4 complete: full MVP works locally; `CRON_SECRET` already validated in `src/env.ts` and present in `.env.local`/`.env.example`.

**Conventions:** gate before each commit: `bun run lint && bun run test && bunx tsc --noEmit`.

---

### Task 1: Cleanup repo methods + MaintenanceService (TDD)

**Files:**
- Modify: `src/server/repositories/report.repository.ts`, `src/server/repositories/seeded-tile.repository.ts`
- Create: `src/server/services/maintenance.service.ts`
- Test: `tests/unit/services/maintenance.service.test.ts`
- Modify: `tests/integration/repositories.test.ts` (append gated case)
- Modify: `src/lib/constants.ts` (add `SEED_TILE_PRUNE_DAYS`)

- [ ] **Step 1: Constant** — append to `src/lib/constants.ts`:

```ts
export const SEED_TILE_PRUNE_DAYS = 7; // cron prunes tile-cache rows older than this
```

- [ ] **Step 2: Failing service tests** — `tests/unit/services/maintenance.service.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import { MaintenanceService } from "@/server/services/maintenance.service";

const NOW = new Date("2026-06-07T12:00:00Z");
const clock = () => NOW;

describe("MaintenanceService.cleanup", () => {
  it("deletes reports past the 90-min TTL and tiles past the prune window", async () => {
    const deleteReportsBefore = vi.fn().mockResolvedValue(12);
    const deleteTilesBefore = vi.fn().mockResolvedValue(3);
    const service = new MaintenanceService(
      { deleteOlderThan: deleteReportsBefore } as unknown as ReportRepository,
      { deleteOlderThan: deleteTilesBefore } as unknown as SeededTileRepository,
      clock,
    );
    const result = await service.cleanup();
    expect(deleteReportsBefore).toHaveBeenCalledWith(new Date(NOW.getTime() - 90 * 60_000));
    expect(deleteTilesBefore).toHaveBeenCalledWith(new Date(NOW.getTime() - 7 * 86_400_000));
    expect(result).toEqual({ reportsDeleted: 12, tilesDeleted: 3 });
  });
});
```

- [ ] **Step 3: Verify failure** — `bun run test` → FAIL (module missing).

- [ ] **Step 4: Repo methods** — append to `ReportRepository`:

```ts
  /** Deletes reports created before the cutoff. Returns deleted count. */
  async deleteOlderThan(cutoff: Date): Promise<number> {
    const rows = await this.db
      .delete(reports)
      .where(lt(reports.createdAt, cutoff))
      .returning({ id: reports.id });
    return rows.length;
  }
```

(add `lt` to the drizzle-orm import). Append to `SeededTileRepository`:

```ts
  /** Deletes tile-cache rows seeded before the cutoff. Returns deleted count. */
  async deleteOlderThan(cutoff: Date): Promise<number> {
    const rows = await this.db
      .delete(seededTiles)
      .where(lt(seededTiles.seededAt, cutoff))
      .returning({ id: seededTiles.id });
    return rows.length;
  }
```

(add `lt` to its import).

- [ ] **Step 5: Service** — `src/server/services/maintenance.service.ts`:

```ts
import { REPORT_TTL_MIN, SEED_TILE_PRUNE_DAYS } from "@/lib/constants";
import type { ReportRepository } from "@/server/repositories/report.repository";
import type { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";

export type CleanupResult = { reportsDeleted: number; tilesDeleted: number };

// DB-bloat control only: every read path already filters by TTL, so correctness
// never depends on this running.
export class MaintenanceService {
  constructor(
    private readonly reportRepo: ReportRepository,
    private readonly tileRepo: SeededTileRepository,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  async cleanup(): Promise<CleanupResult> {
    const now = this.clock();
    const reportCutoff = new Date(now.getTime() - REPORT_TTL_MIN * 60_000);
    const tileCutoff = new Date(now.getTime() - SEED_TILE_PRUNE_DAYS * 86_400_000);
    const [reportsDeleted, tilesDeleted] = await Promise.all([
      this.reportRepo.deleteOlderThan(reportCutoff),
      this.tileRepo.deleteOlderThan(tileCutoff),
    ]);
    return { reportsDeleted, tilesDeleted };
  }
}
```

- [ ] **Step 6: Gated integration test** — append inside the integration describe:

```ts
  it("deleteOlderThan removes only rows past the cutoff", async () => {
    const spot = (await spotRepo.findWithinBounds({ south: 14.0, west: 120.0, north: 15.0, east: 122.0 }, 1))[0];
    // biome-ignore lint/style/noNonNullAssertion: seeded in earlier test
    const spotId = spot!.id;
    await db.insert(schema.reports).values([
      { spotId, seats: "half", noise: "quiet", outlets: "yes", createdAt: new Date(NOW.getTime() - 200 * 60_000) },
      { spotId, seats: "half", noise: "quiet", outlets: "yes", createdAt: new Date(NOW.getTime() - 5 * 60_000) },
    ]);
    const deleted = await reportRepo.deleteOlderThan(new Date(NOW.getTime() - 90 * 60_000));
    expect(deleted).toBeGreaterThanOrEqual(1);
    const stillThere = await reportRepo.findActiveForSpots([spotId], NOW);
    expect(stillThere.length).toBeGreaterThanOrEqual(1); // the 5-min report survives
  });
```

- [ ] **Step 7: Gate + commit** — `bun run test` → 72 unit tests.

```bash
git add -A && git commit -m "feat: add cleanup maintenance service (TDD)"
```

---

### Task 2: Cron route + vercel.json

**Files:**
- Create: `src/app/api/cron/cleanup/route.ts`, `vercel.json`

- [ ] **Step 1: Route** — `src/app/api/cron/cleanup/route.ts`:

```ts
import { env } from "@/env";
import { db } from "@/server/db";
import { ReportRepository } from "@/server/repositories/report.repository";
import { SeededTileRepository } from "@/server/repositories/seeded-tile.repository";
import { MaintenanceService } from "@/server/services/maintenance.service";

export async function GET(req: Request): Promise<Response> {
  const auth = req.headers.get("authorization");
  if (auth !== `Bearer ${env.CRON_SECRET}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const service = new MaintenanceService(new ReportRepository(db), new SeededTileRepository(db));
  const result = await service.cleanup();
  return Response.json({ ok: true, ...result });
}
```

- [ ] **Step 2: vercel.json**:

```json
{
  "crons": [{ "path": "/api/cron/cleanup", "schedule": "0 3 * * *" }]
}
```

(Vercel sends `Authorization: Bearer ${CRON_SECRET}` automatically when the `CRON_SECRET` env var is set on the project.)

- [ ] **Step 3: Verify locally** — start `bun run dev`, then:

```bash
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/api/cron/cleanup           # expect 401
curl -s -H "Authorization: Bearer $(grep '^CRON_SECRET=' .env.local | cut -d= -f2)" http://localhost:3000/api/cron/cleanup
```

Expected: second call returns `{"ok":true,"reportsDeleted":N,"tilesDeleted":M}` (N ≥ 0 — e2e leftovers may be swept). Stop server.

- [ ] **Step 4: Gate + commit** — `bun run lint && bun run test && bunx tsc --noEmit && bun run build`.

```bash
git add -A && git commit -m "feat: add cleanup cron route with bearer auth"
```

---

### Task 3: README + repo polish

**Files:**
- Replace: `README.md`

- [ ] **Step 1: Rewrite README** — replace the stock create-next-app README with: what SeatSignal is (2 sentences), stack table (Next.js+tRPC / Drizzle+Neon / Leaflet+OSM / Bun+Biome), getting started (`bun install`, `.env.example` → `.env.local`, `bun run db:migrate` note with `--env-file`, `bun run dev`), scripts table (dev/build/lint/format/test/test:integration/test:e2e/db:generate/db:migrate), testing notes (e2e writes to dev DB, 90-min self-clean; integration gated on DATABASE_URL_TEST), deploy summary (Vercel + cron + WAF pointer to this plan), OSM/Overpass attribution + usage-policy note, license pointer. Keep it under ~80 lines, plain tone, no marketing fluff.

- [ ] **Step 2: Gate + commit**

```bash
bun run lint && bun run test
git add README.md && git commit -m "docs: write project README"
```

---

### Task 4: Deploy (human gates)

**Files:** none (operations)

- [ ] **Step 1 (human): GitHub repo** — create a GitHub repo and push `master` (user account; `gh repo create seat-signal --private --source . --push` or via UI).

- [ ] **Step 2 (human): Vercel project** — vercel.com → Import the GitHub repo (Next.js auto-detected). Set env vars for Production + Preview: `DATABASE_URL` (Neon pooled), `IP_HASH_SALT`, `CRON_SECRET`, `OVERPASS_ENDPOINT`, `NEXT_PUBLIC_DEFAULT_LAT=14.5995`, `NEXT_PUBLIC_DEFAULT_LON=120.9842`, `NEXT_PUBLIC_APP_NAME=SeatSignal`. Deploy.

- [ ] **Step 3 (human): Verify cron registered** — Vercel project → Settings → Cron Jobs: `/api/cron/cleanup` daily 03:00 UTC listed.

- [ ] **Step 4 (human): WAF rule** — Vercel project → Firewall → add a rate-limit rule on path `/api/trpc/*`: ~60 requests / 60s per IP (Hobby allows one rule — spend it here, per spec).

- [ ] **Step 5: Production smoke (assisted)** — against the live URL:

```bash
curl -s "https://<app>.vercel.app/api/trpc/health" | head -c 200       # "ok":true
curl -s -o /dev/null -w "%{http_code}\n" "https://<app>.vercel.app/api/cron/cleanup"  # 401
```

Browser: map loads with Manila spots, check in on one spot, open its detail URL in an incognito window (share works), paste the URL into a chat client to verify the OG preview renders.

- [ ] **Step 6 (human): Phone smoke** — on a real phone over HTTPS: geolocation prompt on recenter tap, check-in flow ≤10s, bottom sheet drag.

---

## Done = SeatSignal live

After Task 4: the full MVP is deployed on free tiers (Vercel Hobby + Neon free + OSM/Overpass). Post-MVP backlog lives in the spec (busiest-hours, moderation, Upstash rate limits, hover-pin/list-pan polish).
