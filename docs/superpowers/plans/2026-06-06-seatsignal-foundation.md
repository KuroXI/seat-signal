# SeatSignal Foundation Implementation Plan (Plan 1 of 5)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Scaffold SeatSignal (Next.js + tRPC + Drizzle/Neon on Bun/Biome) with a working end-to-end health check and the fully-tested pure domain layer (status aggregation + geo math).

**Architecture:** Next.js App Router serving both UI and tRPC API from one Vercel deploy. OOP server layering (Router → Service → Repository → db singleton) — this plan lays the plumbing up to the context; services/repositories arrive in Plan 2. Domain logic is pure functions, written test-first.

**Tech Stack:** Bun (PM/scripts), Biome (lint/format), Next.js (App Router, TS, Tailwind), tRPC v11 + superjson, TanStack Query, Drizzle ORM + Neon Postgres (neon-http), Vitest, Playwright, Zod.

**Spec:** `docs/superpowers/specs/2026-06-06-seatsignal-design.md`

**Prerequisites:** Bun ≥1.1 installed; a Neon account (free) — Task 4 needs a `DATABASE_URL`.

---

### Task 1: Scaffold Next.js app with Bun + Biome

**Files:**
- Create: Next.js app in repo root (`src/` layout), `biome.json`
- Modify: `package.json` (scripts)
- Delete: ESLint config if generated

- [ ] **Step 1: Scaffold**

Run from `/Users/victor/Documents/Programming/projects/seat-signal`:

```bash
bun create next-app@latest . --typescript --tailwind --app --src-dir --import-alias "@/*" --no-eslint --yes
```

Expected: `src/app/` exists, `bun run dev` target available. If the CLI refuses a non-empty dir, scaffold into `/tmp/seat-signal-scaffold` and copy everything except `.git`, `LICENSE`, `docs/`, `.claude/`, `.superpowers/`, `.gitignore` (merge new ignores into existing `.gitignore` manually).

- [ ] **Step 2: Add Biome, remove ESLint remnants**

```bash
bun add -d @biomejs/biome
rm -f eslint.config.mjs .eslintrc.json
```

Create `biome.json`:

```json
{
  "$schema": "https://biomejs.dev/schemas/2.0.0/schema.json",
  "vcs": { "enabled": true, "clientKind": "git", "useIgnoreFile": true },
  "files": { "ignoreUnknown": true, "includes": ["src/**", "tests/**", "*.ts", "*.tsx", "*.json"] },
  "formatter": { "enabled": true, "indentStyle": "space", "indentWidth": 2 },
  "linter": {
    "enabled": true,
    "rules": { "recommended": true, "suspicious": { "noExplicitAny": "error" } }
  },
  "javascript": { "formatter": { "quoteStyle": "double", "semicolons": "always" } }
}
```

If `bunx biome --version` reports 1.x, change the schema URL to `https://biomejs.dev/schemas/1.9.4/schema.json` and replace `"includes"` with `"include"` (key renamed in v2).

- [ ] **Step 3: Set package.json scripts**

In `package.json`, set:

```json
{
  "scripts": {
    "dev": "next dev",
    "build": "next build",
    "start": "next start",
    "lint": "biome check src",
    "format": "biome format --write src",
    "test": "vitest run",
    "test:watch": "vitest",
    "test:e2e": "playwright test",
    "db:generate": "drizzle-kit generate",
    "db:migrate": "drizzle-kit migrate"
  }
}
```

(`test`/`test:e2e`/`db:*` targets land in Tasks 2 and 4 — fine to declare now.)

- [ ] **Step 4: Verify**

```bash
bun run lint
bun run dev
```

Expected: lint passes (or only auto-fixable style issues — run `bunx biome check --write src` once); dev server serves the default page at `http://localhost:3000`. Stop the server.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "chore: scaffold Next.js app with Bun + Biome"
```

---

### Task 2: Test tooling (Vitest + Playwright)

**Files:**
- Create: `vitest.config.ts`, `playwright.config.ts`, `tests/unit/sanity.test.ts`, `tests/e2e/smoke.spec.ts`

- [ ] **Step 1: Install**

```bash
bun add -d vitest @vitest/coverage-v8 @playwright/test
bunx playwright install chromium
```

- [ ] **Step 2: Vitest config**

Create `vitest.config.ts`:

```ts
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
```

- [ ] **Step 3: Sanity test**

Create `tests/unit/sanity.test.ts`:

```ts
import { describe, expect, it } from "vitest";

describe("sanity", () => {
  it("runs", () => {
    expect(1 + 1).toBe(2);
  });
});
```

Run: `bun run test` — Expected: 1 passed.

- [ ] **Step 4: Playwright config + smoke**

Create `playwright.config.ts`:

```ts
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "tests/e2e",
  use: { baseURL: "http://localhost:3000" },
  webServer: {
    command: "bun run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
```

Create `tests/e2e/smoke.spec.ts`:

```ts
import { expect, test } from "@playwright/test";

test("home page responds", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.ok()).toBe(true);
});
```

Run: `bun run test:e2e` — Expected: 1 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "test: add Vitest and Playwright tooling with smoke tests"
```

---

### Task 3: Validated env + app constants

**Files:**
- Create: `src/env.ts`, `src/lib/constants.ts`, `.env.example`, `.env.local`

- [ ] **Step 1: Install zod**

```bash
bun add zod
```

- [ ] **Step 2: env.ts**

Create `src/env.ts`:

```ts
import { z } from "zod";

const serverSchema = z.object({
  DATABASE_URL: z.string().url(),
  IP_HASH_SALT: z.string().min(16),
  CRON_SECRET: z.string().min(16),
  OVERPASS_ENDPOINT: z.string().url().default("https://overpass-api.de/api/interpreter"),
});

const clientSchema = z.object({
  NEXT_PUBLIC_DEFAULT_LAT: z.coerce.number().default(14.5995),
  NEXT_PUBLIC_DEFAULT_LON: z.coerce.number().default(120.9842),
  NEXT_PUBLIC_APP_NAME: z.string().default("SeatSignal"),
});

// Server-side env — import only from server code.
export const env = serverSchema.parse(process.env);

// Client-safe env — NEXT_PUBLIC_* is inlined at build time, so list keys explicitly.
export const clientEnv = clientSchema.parse({
  NEXT_PUBLIC_DEFAULT_LAT: process.env.NEXT_PUBLIC_DEFAULT_LAT,
  NEXT_PUBLIC_DEFAULT_LON: process.env.NEXT_PUBLIC_DEFAULT_LON,
  NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
});
```

- [ ] **Step 3: constants.ts**

Create `src/lib/constants.ts`:

```ts
export const REPORT_TTL_MIN = 90;
export const STATUS_HALF_LIFE_MIN = 30;
export const POLL_MS = 60_000;
export const MIN_SPOT_ZOOM = 13;
export const TILE_GRID_DEG = 0.05;
export const SEED_TILE_TTL_HOURS = 24;
export const VIEWPORT_SPOT_LIMIT = 200;
export const CHECKIN_COOLDOWN_MIN = 2;
export const MAX_REPORTS_PER_SPOT_PER_HOUR = 10;
export const MAX_REPORTS_PER_IP_PER_HOUR = 50;
export const MAX_USER_SPOTS_PER_IP_PER_HOUR = 3;
export const PROXIMITY_LIMIT_M = 500;
export const SPOT_DEDUPE_RADIUS_M = 30;
```

- [ ] **Step 4: env files**

Create `.env.example`:

```
DATABASE_URL=postgresql://user:pass@ep-xxx.neon.tech/seatsignal?sslmode=require
IP_HASH_SALT=replace-with-32-random-hex-chars
CRON_SECRET=replace-with-random-token
OVERPASS_ENDPOINT=https://overpass-api.de/api/interpreter
NEXT_PUBLIC_DEFAULT_LAT=14.5995
NEXT_PUBLIC_DEFAULT_LON=120.9842
NEXT_PUBLIC_APP_NAME=SeatSignal
```

Copy to `.env.local` and fill `IP_HASH_SALT` + `CRON_SECRET` with `openssl rand -hex 32` output. `DATABASE_URL` gets a real value in Task 4. Confirm `.env.local` is gitignored (`git check-ignore .env.local` prints the path).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: add validated env and app constants"
```

---

### Task 4: Drizzle schema, db client, migration

**Files:**
- Create: `src/server/db/schema.ts`, `src/server/db/index.ts`, `drizzle.config.ts`, `drizzle/` (generated)

- [ ] **Step 1: Install**

```bash
bun add drizzle-orm @neondatabase/serverless server-only
bun add -d drizzle-kit
```

- [ ] **Step 2: Schema**

Create `src/server/db/schema.ts`:

```ts
import {
  bigint,
  bigserial,
  doublePrecision,
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const amenityEnum = pgEnum("amenity_type", ["cafe", "library", "coworking", "other"]);
export const seatsEnum = pgEnum("seats_status", ["empty", "half", "full"]);
export const noiseEnum = pgEnum("noise_status", ["quiet", "moderate", "loud"]);
export const outletsEnum = pgEnum("outlets_status", ["yes", "no"]);
export const sourceEnum = pgEnum("spot_source", ["osm", "user"]);

export const spots = pgTable(
  "spots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    osmId: bigint("osm_id", { mode: "number" }),
    osmType: text("osm_type"),
    source: sourceEnum("source").notNull().default("osm"),
    amenity: amenityEnum("amenity").notNull().default("other"),
    name: text("name").notNull(),
    lat: doublePrecision("lat").notNull(),
    lon: doublePrecision("lon").notNull(),
    address: text("address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("spots_lat_lon_idx").on(t.lat, t.lon),
    uniqueIndex("spots_osm_unique").on(t.osmType, t.osmId),
  ],
);

export const reports = pgTable(
  "reports",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    spotId: uuid("spot_id")
      .notNull()
      .references(() => spots.id, { onDelete: "cascade" }),
    seats: seatsEnum("seats").notNull(),
    noise: noiseEnum("noise").notNull(),
    outlets: outletsEnum("outlets").notNull(),
    // Anti-abuse signals — never returned to clients.
    deviceId: text("device_id"),
    ipHash: text("ip_hash"),
    reporterLat: doublePrecision("reporter_lat"),
    reporterLon: doublePrecision("reporter_lon"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reports_spot_created_idx").on(t.spotId, t.createdAt),
    index("reports_created_idx").on(t.createdAt),
    index("reports_iphash_created_idx").on(t.ipHash, t.createdAt),
    index("reports_device_created_idx").on(t.deviceId, t.createdAt),
  ],
);

export const seededTiles = pgTable(
  "seeded_tiles",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tileKey: text("tile_key").notNull(),
    seededAt: timestamp("seeded_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("seeded_tiles_key_unique").on(t.tileKey),
    index("seeded_tiles_seeded_idx").on(t.seededAt),
  ],
);

export type Spot = typeof spots.$inferSelect;
export type NewSpot = typeof spots.$inferInsert;
export type Report = typeof reports.$inferSelect;
export type NewReport = typeof reports.$inferInsert;
export type SeededTile = typeof seededTiles.$inferSelect;
```

- [ ] **Step 3: db client (module singleton, server-only)**

Create `src/server/db/index.ts`:

```ts
import "server-only";
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { env } from "@/env";
import * as schema from "./schema";

const sql = neon(env.DATABASE_URL);
export const db = drizzle(sql, { schema });
export type Database = typeof db;
```

- [ ] **Step 4: drizzle config**

Create `drizzle.config.ts`:

```ts
import { defineConfig } from "drizzle-kit";

export default defineConfig({
  schema: "./src/server/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL ?? "" },
});
```

- [ ] **Step 5: Create Neon DB and migrate** *(human gate: needs Neon account)*

Create a Neon project named `seatsignal` at console.neon.tech, copy the pooled connection string into `.env.local` as `DATABASE_URL`. Then:

```bash
bun run db:generate
bun run db:migrate
```

Expected: `drizzle/0000_*.sql` created; migrate exits 0. Verify with:

```bash
bunx drizzle-kit studio
```

(or run `select table_name from information_schema.tables where table_schema='public';` in the Neon SQL editor — expect `spots`, `reports`, `seeded_tiles`, `__drizzle_migrations`).

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: add Drizzle schema, Neon client, and initial migration"
```

---

### Task 5: tRPC plumbing with end-to-end health check

**Files:**
- Create: `src/server/api/trpc.ts`, `src/server/api/context.ts`, `src/server/api/root.ts`, `src/app/api/trpc/[trpc]/route.ts`, `src/trpc/query-client.ts`, `src/trpc/client.tsx`, `src/trpc/server.ts`, `src/hooks/useDeviceId.ts`
- Modify: `src/app/layout.tsx`, `src/app/page.tsx`

- [ ] **Step 1: Install**

```bash
bun add @trpc/server @trpc/client @trpc/react-query @tanstack/react-query superjson
```

- [ ] **Step 2: Context (request-scoped; composition-root seam)**

Create `src/server/api/context.ts`:

```ts
import { createHash } from "node:crypto";
import { db } from "@/server/db";
import { env } from "@/env";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export async function createTRPCContext(opts: { headers: Headers }) {
  const ip = opts.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  return {
    db,
    ipHash: sha256(ip + env.IP_HASH_SALT),
    deviceId: opts.headers.get("x-device-id"),
    // buildServices() composition root is added here in Plan 2 when the first
    // service class exists (spec: "OOP architecture rules").
  };
}

export type Context = Awaited<ReturnType<typeof createTRPCContext>>;
```

- [ ] **Step 3: initTRPC**

Create `src/server/api/trpc.ts`:

```ts
import { initTRPC } from "@trpc/server";
import superjson from "superjson";
import type { Context } from "./context";

const t = initTRPC.context<Context>().create({ transformer: superjson });

export const createTRPCRouter = t.router;
export const publicProcedure = t.procedure;
```

- [ ] **Step 4: Root router with health procedure**

Create `src/server/api/root.ts`:

```ts
import { sql } from "drizzle-orm";
import { createTRPCRouter, publicProcedure } from "./trpc";

export const appRouter = createTRPCRouter({
  health: publicProcedure.query(async ({ ctx }) => {
    const rows = await ctx.db.execute(sql`select 1 as ok`);
    return { ok: rows.rows[0]?.ok === 1, time: new Date() };
  }),
});

export type AppRouter = typeof appRouter;
```

- [ ] **Step 5: Route handler**

Create `src/app/api/trpc/[trpc]/route.ts`:

```ts
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import { createTRPCContext } from "@/server/api/context";
import { appRouter } from "@/server/api/root";

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: "/api/trpc",
    req,
    router: appRouter,
    createContext: () => createTRPCContext({ headers: req.headers }),
  });

export { handler as GET, handler as POST };
```

- [ ] **Step 6: Device ID hook**

Create `src/hooks/useDeviceId.ts`:

```ts
"use client";

const KEY = "seatsignal-device-id";

export function getDeviceId(): string {
  if (typeof window === "undefined") return "";
  let id = window.localStorage.getItem(KEY);
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem(KEY, id);
  }
  return id;
}
```

- [ ] **Step 7: Client provider**

Create `src/trpc/query-client.ts`:

```ts
import { QueryClient } from "@tanstack/react-query";
import superjson from "superjson";

export function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000 },
      dehydrate: { serializeData: superjson.serialize },
      hydrate: { deserializeData: superjson.deserialize },
    },
  });
}
```

Create `src/trpc/client.tsx`:

```tsx
"use client";

import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createTRPCReact } from "@trpc/react-query";
import { useState } from "react";
import superjson from "superjson";
import { getDeviceId } from "@/hooks/useDeviceId";
import type { AppRouter } from "@/server/api/root";
import { makeQueryClient } from "./query-client";

export const trpc = createTRPCReact<AppRouter>();

let browserQueryClient: QueryClient | undefined;
function getQueryClient() {
  if (typeof window === "undefined") return makeQueryClient();
  browserQueryClient ??= makeQueryClient();
  return browserQueryClient;
}

export function TRPCProvider(props: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  const [trpcClient] = useState(() =>
    trpc.createClient({
      links: [
        httpBatchLink({
          url: "/api/trpc",
          transformer: superjson,
          headers: () => ({ "x-device-id": getDeviceId() }),
        }),
      ],
    }),
  );
  return (
    <trpc.Provider client={trpcClient} queryClient={queryClient}>
      <QueryClientProvider client={queryClient}>{props.children}</QueryClientProvider>
    </trpc.Provider>
  );
}
```

Create `src/trpc/server.ts` (RSC caller, used by detail page in Plan 4):

```ts
import "server-only";
import { headers } from "next/headers";
import { createTRPCContext } from "@/server/api/context";
import { appRouter } from "@/server/api/root";

export async function serverCaller() {
  const ctx = await createTRPCContext({ headers: await headers() });
  return appRouter.createCaller(ctx);
}
```

- [ ] **Step 8: Wire provider into layout**

In `src/app/layout.tsx`, wrap children:

```tsx
import { TRPCProvider } from "@/trpc/client";
// inside the body tag:
<TRPCProvider>{children}</TRPCProvider>
```

- [ ] **Step 9: Verify end-to-end**

```bash
bun run dev
curl -s "http://localhost:3000/api/trpc/health" | head -c 400
```

Expected: JSON containing `"ok":true` (superjson-wrapped). Stop the server.

- [ ] **Step 10: Commit**

```bash
git add -A && git commit -m "feat: add tRPC plumbing with health check and device-id header"
```

---

### Task 6: Status aggregation domain function (TDD)

**Files:**
- Test: `tests/unit/domain/status.test.ts`
- Create: `src/server/domain/status.ts`

- [ ] **Step 1: Write the failing tests**

Create `tests/unit/domain/status.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { computeStatus } from "@/server/domain/status";
import type { Report } from "@/server/db/schema";

const NOW = new Date("2026-06-06T12:00:00Z");

function report(overrides: Partial<Report> & { minutesAgo: number }): Report {
  const { minutesAgo, ...rest } = overrides;
  return {
    id: 1,
    spotId: "spot-1",
    seats: "half",
    noise: "moderate",
    outlets: "yes",
    deviceId: null,
    ipHash: null,
    reporterLat: null,
    reporterLon: null,
    createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
    ...rest,
  } as Report;
}

describe("computeStatus", () => {
  it("returns null for no reports", () => {
    expect(computeStatus([], NOW)).toBeNull();
  });

  it("single report wins outright", () => {
    const s = computeStatus([report({ minutesAgo: 5, seats: "empty" })], NOW);
    expect(s?.seats).toBe("empty");
    expect(s?.reportCount).toBe(1);
    expect(s?.confidence).toBe("low");
  });

  it("fresh report outweighs several near-expiry ones (30-min half-life)", () => {
    // 3 reports at 85 min: weight ≈ 3 * 0.5^(85/30) ≈ 0.42
    // 1 report at 2 min: weight ≈ 0.5^(2/30) ≈ 0.95 → fresh wins
    const s = computeStatus(
      [
        report({ id: 1, minutesAgo: 85, seats: "full" }),
        report({ id: 2, minutesAgo: 85, seats: "full" }),
        report({ id: 3, minutesAgo: 85, seats: "full" }),
        report({ id: 4, minutesAgo: 2, seats: "empty" }),
      ],
      NOW,
    );
    expect(s?.seats).toBe("empty");
  });

  it("equal weights tie-break to most recent report's value", () => {
    const s = computeStatus(
      [
        report({ id: 1, minutesAgo: 10, seats: "empty" }),
        report({ id: 2, minutesAgo: 10, seats: "full" }),
      ],
      NOW,
    );
    // identical weights and timestamps → most-recent is ambiguous → conservative wins
    expect(s?.seats).toBe("full");
  });

  it("higher summed weight wins regardless of conservatism", () => {
    const s = computeStatus(
      [
        report({ id: 1, minutesAgo: 20, seats: "full" }),
        report({ id: 2, minutesAgo: 20, seats: "full" }),
        report({ id: 3, minutesAgo: 5, seats: "empty" }),
        report({ id: 4, minutesAgo: 33.2, seats: "empty" }),
        // weights: full ≈ 2*0.63 = 1.26 ; empty ≈ 0.89 + 0.46 = 1.35 → empty wins on weight
      ],
      NOW,
    );
    expect(s?.seats).toBe("empty");
  });

  it("exact weight tie breaks to the most-recent report's value", () => {
    const s = computeStatus(
      [
        // two "full" at exactly one half-life: 2 * 0.5 = 1.0
        report({ id: 1, minutesAgo: 30, seats: "full" }),
        report({ id: 2, minutesAgo: 30, seats: "full" }),
        // one "empty" right now: weight 1.0 → exact tie; empty is strictly newest
        report({ id: 3, minutesAgo: 0, seats: "empty" }),
      ],
      NOW,
    );
    expect(s?.seats).toBe("empty");
  });

  it("dimensions aggregate independently", () => {
    const s = computeStatus(
      [
        report({ id: 1, minutesAgo: 5, seats: "empty", noise: "loud", outlets: "no" }),
        report({ id: 2, minutesAgo: 60, seats: "full", noise: "quiet", outlets: "yes" }),
      ],
      NOW,
    );
    expect(s?.seats).toBe("empty");
    expect(s?.noise).toBe("loud");
    expect(s?.outlets).toBe("no");
  });

  it("confidence tiers: 1=low, 2-3=medium, 4+=high", () => {
    const make = (n: number) =>
      computeStatus(
        Array.from({ length: n }, (_, i) => report({ id: i + 1, minutesAgo: 5 })),
        NOW,
      );
    expect(make(1)?.confidence).toBe("low");
    expect(make(2)?.confidence).toBe("medium");
    expect(make(3)?.confidence).toBe("medium");
    expect(make(4)?.confidence).toBe("high");
  });

  it("reports lastReportAt as the newest createdAt", () => {
    const s = computeStatus(
      [report({ id: 1, minutesAgo: 50 }), report({ id: 2, minutesAgo: 5 })],
      NOW,
    );
    expect(s?.lastReportAt.toISOString()).toBe(
      new Date(NOW.getTime() - 5 * 60_000).toISOString(),
    );
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `bun run test` — Expected: FAIL, cannot resolve `@/server/domain/status`.

- [ ] **Step 3: Implement**

Create `src/server/domain/status.ts`:

```ts
import { STATUS_HALF_LIFE_MIN } from "@/lib/constants";
import type { Report } from "@/server/db/schema";

export type Confidence = "low" | "medium" | "high";

export type AggregatedStatus = {
  seats: Report["seats"];
  noise: Report["noise"];
  outlets: Report["outlets"];
  reportCount: number;
  lastReportAt: Date;
  confidence: Confidence;
};

// Ordered least→most conservative; ties resolve toward the END of each list
// so the displayed status never over-promises.
const CONSERVATIVE_ORDER = {
  seats: ["empty", "half", "full"],
  noise: ["quiet", "moderate", "loud"],
  outlets: ["yes", "no"],
} as const;

type Dimension = keyof typeof CONSERVATIVE_ORDER;

const EPSILON = 1e-9;

function weight(report: Report, now: Date): number {
  const ageMin = Math.max(0, (now.getTime() - report.createdAt.getTime()) / 60_000);
  return 0.5 ** (ageMin / STATUS_HALF_LIFE_MIN);
}

function pickValue<D extends Dimension>(
  dim: D,
  reports: Report[],
  now: Date,
): Report[D] {
  const totals = new Map<string, number>();
  for (const r of reports) {
    const v = r[dim] as string;
    totals.set(v, (totals.get(v) ?? 0) + weight(r, now));
  }
  const max = Math.max(...totals.values());
  const tied = [...totals.entries()]
    .filter(([, w]) => max - w < EPSILON)
    .map(([v]) => v);
  if (tied.length === 1) return tied[0] as Report[D];

  // Tie-break 1: value of the single most-recent report, if it is one of the tied values
  // and is strictly newer than every report carrying the other tied values.
  const newest = [...reports].sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime(),
  )[0];
  const newestValue = newest[dim] as string;
  if (tied.includes(newestValue)) {
    const rival = reports.find(
      (r) =>
        (r[dim] as string) !== newestValue &&
        tied.includes(r[dim] as string) &&
        r.createdAt.getTime() >= newest.createdAt.getTime(),
    );
    if (!rival) return newestValue as Report[D];
  }

  // Tie-break 2: most conservative.
  const order = CONSERVATIVE_ORDER[dim] as readonly string[];
  return tied.sort((a, b) => order.indexOf(b) - order.indexOf(a))[0] as Report[D];
}

export function computeStatus(
  freshReports: Report[],
  now: Date,
): AggregatedStatus | null {
  if (freshReports.length === 0) return null;
  const lastReportAt = freshReports.reduce(
    (latest, r) => (r.createdAt > latest ? r.createdAt : latest),
    freshReports[0].createdAt,
  );
  const n = freshReports.length;
  return {
    seats: pickValue("seats", freshReports, now),
    noise: pickValue("noise", freshReports, now),
    outlets: pickValue("outlets", freshReports, now),
    reportCount: n,
    lastReportAt,
    confidence: n >= 4 ? "high" : n >= 2 ? "medium" : "low",
  };
}
```

- [ ] **Step 4: Run to verify pass**

Run: `bun run test` — Expected: all status tests PASS.

Note: `src/server/db/index.ts` has `server-only` but `schema.ts` does not — importing only the schema types in tests is safe.

- [ ] **Step 5: Commit**

```bash
git add tests/unit/domain/status.test.ts src/server/domain/status.ts
git commit -m "feat: add recency-weighted status aggregation (TDD)"
```

---

### Task 7: Geo math library (TDD)

**Files:**
- Test: `tests/unit/lib/geo.test.ts`
- Create: `src/lib/geo.ts`

- [ ] **Step 1: Write the failing tests**

Create `tests/unit/lib/geo.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { haversineMeters, snapBboxToTileGrid, tileKeysForBbox } from "@/lib/geo";

describe("haversineMeters", () => {
  it("zero distance for identical points", () => {
    expect(haversineMeters(14.5995, 120.9842, 14.5995, 120.9842)).toBe(0);
  });

  it("known distance: Manila City Hall to Rizal Park ≈ 700m", () => {
    const d = haversineMeters(14.5896, 120.9816, 14.5832, 120.9794);
    expect(d).toBeGreaterThan(600);
    expect(d).toBeLessThan(850);
  });

  it("symmetric", () => {
    const a = haversineMeters(14.6, 121.0, 14.7, 121.1);
    const b = haversineMeters(14.7, 121.1, 14.6, 121.0);
    expect(a).toBeCloseTo(b, 6);
  });
});

describe("snapBboxToTileGrid", () => {
  it("expands bbox outward to 0.05° grid lines", () => {
    const snapped = snapBboxToTileGrid({
      south: 14.612, west: 120.973, north: 14.638, east: 121.012,
    });
    expect(snapped).toEqual({ south: 14.6, west: 120.95, north: 14.65, east: 121.05 });
  });

  it("already-aligned bbox is unchanged", () => {
    const b = { south: 14.6, west: 120.95, north: 14.65, east: 121.0 };
    expect(snapBboxToTileGrid(b)).toEqual(b);
  });
});

describe("tileKeysForBbox", () => {
  it("single tile for a bbox inside one cell", () => {
    expect(
      tileKeysForBbox({ south: 14.612, west: 120.962, north: 14.638, east: 120.988 }),
    ).toEqual(["14.6:120.95"]);
  });

  it("2x2 tiles when bbox spans grid lines", () => {
    const keys = tileKeysForBbox({
      south: 14.612, west: 120.973, north: 14.662, east: 121.012,
    });
    expect(keys.sort()).toEqual(
      ["14.6:120.95", "14.6:121", "14.65:120.95", "14.65:121"].sort(),
    );
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `bun run test` — Expected: FAIL, cannot resolve `@/lib/geo`.

- [ ] **Step 3: Implement**

Create `src/lib/geo.ts`:

```ts
import { TILE_GRID_DEG } from "@/lib/constants";

export type Bbox = { south: number; west: number; north: number; east: number };

const EARTH_RADIUS_M = 6_371_000;

export function haversineMeters(
  lat1: number, lon1: number, lat2: number, lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
}

// Round to the grid without floating-point drift (0.05° steps → 2 decimals is safe).
function snapDown(value: number): number {
  return Number((Math.floor(value / TILE_GRID_DEG) * TILE_GRID_DEG).toFixed(2));
}
function snapUp(value: number): number {
  return Number((Math.ceil(value / TILE_GRID_DEG) * TILE_GRID_DEG).toFixed(2));
}

export function snapBboxToTileGrid(bbox: Bbox): Bbox {
  return {
    south: snapDown(bbox.south),
    west: snapDown(bbox.west),
    north: snapUp(bbox.north),
    east: snapUp(bbox.east),
  };
}

export function tileKey(south: number, west: number): string {
  // Number() normalizes "121.00" → "121" so keys are canonical.
  return `${Number(south.toFixed(2))}:${Number(west.toFixed(2))}`;
}

export function tileKeysForBbox(bbox: Bbox): string[] {
  const snapped = snapBboxToTileGrid(bbox);
  const keys: string[] = [];
  for (let s = snapped.south; s < snapped.north - 1e-9; s = Number((s + TILE_GRID_DEG).toFixed(2))) {
    for (let w = snapped.west; w < snapped.east - 1e-9; w = Number((w + TILE_GRID_DEG).toFixed(2))) {
      keys.push(tileKey(s, w));
    }
  }
  return keys;
}
```

- [ ] **Step 4: Run to verify pass**

Run: `bun run test` — Expected: all tests PASS (status + geo + sanity).

- [ ] **Step 5: Lint + commit**

```bash
bun run lint
git add tests/unit/lib/geo.test.ts src/lib/geo.ts
git commit -m "feat: add haversine and tile-grid geo math (TDD)"
```

---

### Task 8: Foundation acceptance check

**Files:** none (verification only)

- [ ] **Step 1: Full suite**

```bash
bun run lint && bun run test && bun run build
```

Expected: lint clean, all unit tests pass, production build succeeds.

- [ ] **Step 2: E2E smoke**

```bash
bun run test:e2e
```

Expected: smoke spec passes.

- [ ] **Step 3: Health over real DB**

```bash
bun run dev
curl -s "http://localhost:3000/api/trpc/health"
```

Expected: `"ok":true` in response (proves Neon round-trip). Stop server.

- [ ] **Step 4: Commit any stragglers**

```bash
git status --short
```

Expected: clean tree. If not, review, stage, commit with an accurate message.

---

## Out of scope for this plan (later plans)

- Plan 2: OverpassClient + parser, repositories, services + `buildServices()` composition root, `spots.getInViewport/getById/seedViewport` (build steps 5–7)
- Plan 3: Map + list UI, Zustand store, polling, Warm Café theme (steps 8–9)
- Plan 4: Check-in flow, rate limiting, detail page, geolocation, add-spot (steps 10–13)
- Plan 5: Cleanup cron, WAF, deploy + phone smoke-test (steps 14–15)
