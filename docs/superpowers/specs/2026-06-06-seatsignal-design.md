# SeatSignal — Design Spec

**Date:** 2026-06-06
**Status:** Approved

## Problem

Students and remote workers waste trips to study spots (cafés, libraries, coworking spaces) that turn out to be full, noisy, or outlet-less. Existing tools (Google Maps, Yelp) show that a place exists, not whether it's usable *right now*.

## Product

SeatSignal is a crowdsourced, real-time study-spot finder web app:

- Browse a map + list of nearby study spots.
- Anyone anonymously checks in (~10 seconds): seat availability (empty / half / full), noise (quiet / moderate / loud), outlets (yes / no).
- Reports auto-expire after 90 minutes so displayed status is always fresh.
- Per-spot detail page with report history and a shareable URL.
- No accounts. Everything runs on free tiers.

### MVP scope

1. Map + list home view (shared data, never disagree)
2. 10-second anonymous check-in flow
3. Spot detail page (history, shareable URL, OG preview image)
4. Geolocation near-me (on explicit tap only)
5. Add-missing-spot form

Out of scope for MVP (documented upgrade paths): accounts, busiest-hours analytics, moderation UI, push notifications, CAPTCHA, Upstash rate limiting.

## Stack (locked)

| Concern | Choice |
|---|---|
| Framework | Next.js (App Router, latest stable) + tRPC v11 + TanStack Query — single Vercel deploy |
| Database | Neon Postgres free tier + Drizzle ORM, **neon-http** driver (module-singleton handle; no interactive transactions needed — reports are append-only) |
| Map | Leaflet + react-leaflet, OSM raster tiles + required attribution |
| Spot data | On-demand seeding from OSM Overpass API + user-added spots |
| Freshness | Polling — TanStack Query `refetchInterval: 60_000`, paused in background tabs. No SSE/WebSockets/webhooks |
| Tests | Vitest (unit + integration) + Playwright (E2E), written alongside each implementation step |
| Runtime/PM | **Bun** — package manager + script runner (`bun install`, `bun run dev/build/test`). Vitest stays the unit-test runner (richer mocking/fixtures than `bun test`); Vercel builds Next.js normally |
| Lint/format | **Biome** — replaces ESLint + Prettier. Single `biome.json`; layering import guard (no client imports of `server/`) enforced via Biome lint rules where supported, `import "server-only"` as the hard backstop |
| Execution tooling | Hybrid: superpowers writing-plans produces the plan; **Smithers** (smithers-orchestrator, runs on Bun) pilots execution of early phases with review/approval gates; fall back to superpowers execution if friction |

## Server architecture (OOP)

Layering with one-way dependencies:

```
tRPC routers (thin: zod parse → delegate)
  → Services (business logic; injected clock for deterministic time)
    → Repositories (Drizzle queries) + OverpassClient (gateway class)
      → db singleton (neon-http, `import "server-only"`)
```

- **Composition root:** `buildServices()` called in tRPC `createContext`. Manual constructor injection — **no DI container** (reflect-metadata hurts serverless cold starts).
- **Anemic rows + pure domain function:** no rich entity classes. The one real domain rule — status aggregation — is a pure `computeStatus(reports, now)` in `server/domain/status.ts`.
- **DTO boundary:** class instances don't survive the tRPC wire (superjson strips methods). Services return plain DTOs via `toSpotDTO` / `toReportDTO` mappers. Abuse columns (deviceId, ipHash, reporter coords) are never serialized into DTOs.
- **OOP never leaks client-side:** React stays functional; zod schemas in `server/schemas/` are the shared contract; client imports only the `AppRouter` type.

### File structure

```
drizzle.config.ts, vercel.json (cron), .env.example
src/
├── env.ts                          # zod-validated env, fail fast
├── app/
│   ├── layout.tsx                  # TRPCProvider, OSM attribution
│   ├── page.tsx                    # home: map + list (RSC shell)
│   ├── opengraph-image.tsx
│   ├── api/trpc/[trpc]/route.ts
│   ├── api/cron/cleanup/route.ts   # daily, CRON_SECRET-guarded
│   └── spot/[id]/page.tsx          # detail RSC + generateMetadata + opengraph-image.tsx
├── components/
│   ├── map/      MapWrapper (dynamic ssr:false), MapView ('use client'), SpotMarker, ViewportTracker, RecenterButton
│   ├── spots/    SpotList, SpotListItem, StatusPill, FreshnessDot
│   ├── checkin/  CheckInSheet, SegmentedControl, AddSpotSheet
│   ├── detail/   SpotHeader, ReportHistory, ShareButton
│   └── ui/       BottomSheet, Skeleton, EmptyState, Toast
├── hooks/        useGeolocation, useViewportSpots, useDeviceId, useLastMapPosition
├── lib/          geo.ts (haversine/bbox/tileKey/zoom guard), freshness.ts, constants.ts
├── server/
│   ├── db/           index.ts (neon-http singleton + server-only), schema.ts
│   ├── domain/       status.ts (computeStatus), spot.dto.ts, report.dto.ts
│   ├── repositories/ spot.repository.ts, report.repository.ts, seeded-tile.repository.ts
│   ├── services/     spot.service.ts, report.service.ts
│   ├── gateways/     overpass.client.ts, overpass.parse.ts
│   ├── schemas/      spot.schema.ts, report.schema.ts (zod)
│   └── api/          trpc.ts, context.ts (composition root), root.ts,
│                     routers/ spots.router.ts, reports.router.ts, checkin.router.ts
└── trpc/         client.tsx, query-client.ts, server.ts (RSC caller)
```

## Data model (Drizzle, 3 tables)

- **spots:** `id uuid pk defaultRandom` (non-enumerable share URLs), `osmId bigint?`, `osmType text?`, `source enum(osm|user)`, `amenity enum(cafe|library|coworking|other)`, `name`, `lat/lon doublePrecision`, `address?`, `createdAt`. Indexes: `(lat, lon)` btree for bbox; unique `(osmType, osmId)` for Overpass dedupe (`onConflictDoNothing`).
- **reports:** `id bigserial pk`, `spotId uuid fk cascade`, `seats enum(empty|half|full)`, `noise enum(quiet|moderate|loud)`, `outlets enum(yes|no)`, abuse signals `deviceId?`, `ipHash?` (sha256(ip+salt), never raw IP), `reporterLat/Lon?`, `createdAt`. Indexes: `(spotId, createdAt)` hot path, `(createdAt)` cleanup, `(ipHash, createdAt)` + `(deviceId, createdAt)` rate limits. **No separate rate-limit table — report rows are the ledger.**
- **seededTiles:** `tileKey text unique` (bbox snapped to ~0.05° grid), `seededAt`. DB-backed Overpass cache (survives lambda recycling), 24h TTL.

## API (tRPC routers → services)

`createContext`: `x-forwarded-for` → `ipHash`, `x-device-id` header → `deviceId`, `buildServices()`. `rateLimitedProcedure` middleware runs Postgres count checks before resolvers.

- **spots.getInViewport** `{bbox, zoom}` → `SpotWithStatusDTO[]`. Hot polled path: zoom < 13 → `[]`; bbox query LIMIT 200; one fresh-reports query (`created_at > now() - 90min`, `spot_id = ANY(...)`); group in JS; `computeStatus` per spot. Two queries total. **Never calls Overpass.**
- **spots.seedViewport** `{bbox, zoom}` → `{seeded, cached}`. Client-triggered on empty viewport: tile cached <24h → short-circuit; else Overpass fetch (8s timeout, descriptive User-Agent), upsert dedupe, record tile. Overpass failure → swallow, `{cached:true}` (graceful degrade).
- **spots.getById** `{id}` → detail/RSC/OG.
- **spots.add** (rate-limited) `{name 2..80, lat, lon, amenity}` → reject within ~30m of existing spot; insert `source:'user'`.
- **reports.getHistory** `{spotId}` → last 50 with `isStale` flag past 90 min.
- **checkin.submit** (rate-limited) `{spotId, seats, noise, outlets, reporterLat?, reporterLon?}` → recomputed status. Order: rate limit → spot exists → soft proximity (coords present && >500m → reject; absent → allow) → exact-dup suppression (same device, identical values <2min → silent no-op) → insert → re-aggregate.
- **Cron** `api/cron/cleanup` (daily, Bearer CRON_SECRET): delete expired reports + stale seededTiles. Bloat control only — correctness always comes from time-filtered reads.

## Status aggregation (single source of truth)

`computeStatus(freshReports, now)` in pure TS:
- Empty input → `null` ("No recent reports", grey).
- Recency weight `0.5 ** (ageMinutes / 30)` (30-min half-life).
- Per dimension: max weighted category; ties → most-recent report's value, then conservative (`full > half > empty`, `loud > moderate > quiet`, `no > yes`) — status never over-promises.
- Returns `{seats, noise, outlets, reportCount, lastReportAt, confidence: low(1)|medium(2-3)|high(4+)}`.

## UI design (validated via visual companion)

- **Visual style: Warm Café** — cream background (#faf6f0 family), espresso brown primary (#8c5a3a), sage green for positive status, rounded corners, soft warm shadows. Status colors: sage = empty seats, amber = half, terracotta = full, grey = no data.
- **Home layout (mobile): split** — map ~55vh on top, list in a draggable bottom sheet expanding to full screen.
- **Home layout (desktop ≥1024px): full-bleed map + floating panel** — map fills the window; semi-translucent list panel (~30% width) floats top-right with scrollable spot cards; floating logo chip top-left; hover a card highlights its pin. Add-spot sheet becomes a centered modal on desktop. Map and list share one query via a Zustand `{bbox, zoom, userCoords}` store; selecting a list item pans the map, moving the map re-sorts the list.
- **Spot selection (amended 2026-06-07 via visual companion):** tapping a marker or list card does NOT navigate. Mobile: the check-in sheet opens over the map with a "Details →" link to `/spot/[id]`. Desktop: the floating panel drills into a **full detail view** ("← All spots" back, Share, status pills, inline check-in form, scrolling report history). The `/spot/[id]` page remains the share/SEO surface and the mobile deep view.
- **Check-in form: segmented rows** — 3 segmented controls (seats / noise / outlets) pre-selected to the spot's current aggregated status (fallback when no status: half / moderate / yes) + explicit Submit button. 1–4 taps. One shared form component renders inside the mobile sheet, the desktop panel detail, and the detail page. Optimistic update patches both query caches; rollback + toast on error; client-side 2-min cooldown mirror in localStorage.
- **Map fallback:** last viewed position persisted in localStorage; first-ever visit centers on **Manila, PH (14.5995, 120.9842)**. Geolocation requested only on RecenterButton tap; denied → dismissible banner, app fully usable.
- **Map engine (amended 2026-06-07): MapLibre GL + OpenFreeMap vector tiles** — replaces Leaflet + OSM raster. No token, no usage caps; smooth vector rendering. React binding via the maintained MapLibre React wrapper; `dynamic(import, {ssr:false})` wrapper retained (GL needs window); `maplibre-gl` CSS imported in the client component; DOM `<Marker>` divs colored by status (replaces CircleMarker). OSM attribution still required (style's attribution control).
- **States all designed:** tile shimmer, list skeletons, zoom-out empty state ("Zoom in to see spots"), seeding notice ("Finding spots near you…"), post-seed "No spots — add one" CTA, error toast keeping last-good data, FreshnessDot greys past 60 min.
- Polling: 60s, paused when tab hidden, `placeholderData: keepPreviousData`, query key snapped to tile grid, random startup stagger.

## Abuse mitigation (no accounts, all free)

1. Vercel WAF single free rule: ~60 req/60s/IP on `/api/trpc/*`.
2. `rateLimitedProcedure` Postgres counters (reuse report indexes): ≤1/2min per (device, spot); ≤10/hr per spot; ≤50/hr per ipHash; ≤3/hr user-added spots per ipHash → `TOO_MANY_REQUESTS`.
3. Exact-duplicate suppression; 500m soft geofence; 30m add-spot dedupe.
4. Zoom ≥13 guard + 24h tile TTL (protects Overpass usage policy).
5. Privacy: salted-hash IPs only; abuse columns never reach clients.

## Error handling

- Overpass down/timeout → seeding silently degrades; map serves cached spots.
- Neon cold start → TanStack retry + `keepPreviousData` masks first-request latency.
- tRPC errors → toast + last-good data + Retry; rate-limit breaches surface as friendly cooldown messages (client mirrors the 2-min rule so users learn before hitting a 429).
- Geolocation denied → never blocks; banner only.

## Testing (full pyramid, alongside each step)

- **Unit (Vitest):** `computeStatus` fixtures (conflicts, near-expiry vs fresh, ties → conservative); geo math; Overpass parser vs saved fixture; `OverpassClient` with fake `fetchFn`; services with mocked repos + fixed clock.
- **Integration (Vitest + real Postgres — Docker local / Neon branch CI):** repository bbox edges, 90-min cutoff, upsert dedupe, rate-limit counts, cascade delete; migration smoke.
- **E2E (Playwright, Overpass mocked via route interception):** map loads; seed flow; check-in flow incl. optimistic update; cooldown; detail + share + meta tags; geolocation grant/deny.
- Commands: `bun run test` (vitest), `bun run test:integration`, `bun run test:e2e` (playwright); `bun run lint` / `bun run format` (biome check/format).

## Env + deploy

`.env` (zod-validated in `src/env.ts`): `DATABASE_URL`, `IP_HASH_SALT`, `CRON_SECRET`, `OVERPASS_ENDPOINT`, `NEXT_PUBLIC_DEFAULT_LAT=14.5995`, `NEXT_PUBLIC_DEFAULT_LON=120.9842`, `NEXT_PUBLIC_APP_NAME=SeatSignal`.
`vercel.json`: daily cleanup cron at 03:00 UTC.
Deploy: Neon project → drizzle-kit migrate → Vercel import + env vars + WAF rule → verify cron.

## Build order

1. Scaffold (`bun create next-app` TS/Tailwind/src + all deps via `bun add` + Biome config + test configs + env.ts; remove ESLint defaults)
2. DB layer (schema, neon-http client, migrate)
3. tRPC plumbing + OOP skeleton (composition root, health procedure E2E)
4. Pure domain test-first (status.ts, geo.ts)
5. OverpassClient + parser (fixture-tested)
6. Read path (repositories → SpotService → getInViewport/getById)
7. Seeding (seedViewport + tile cache)
8. Map UI (Leaflet + Zustand + polling + seed-on-empty)
9. List UI (components + states)
10. Check-in (ReportService + rateLimitedProcedure + sheet + optimistic updates)
11. Detail page (history, OG, share)
12. Geolocation near-me + last-position persistence
13. Add-spot flow
14. Cron + abuse-hardening verification
15. Deploy + phone smoke-test

## Decision log

| Decision | Choice | Why |
|---|---|---|
| Realtime | Polling 60s | Vercel serverless-friendly; 90-min-expiry data doesn't need push; webhooks can't reach browsers |
| DI | Manual constructor injection | Container reflection costs cold-start; graph is 5 objects |
| Entities | Anemic + pure computeStatus | Rich classes don't survive tRPC serialization; one domain rule |
| Aggregation | TS only, not SQL | One rule one language; LATERAL brittle on neon-http |
| Rate limiting | Postgres counters on report rows | No extra infra; indexes already exist |
| Seed trigger | Explicit client mutation | Never blocks the hot polled path on an 8s Overpass call |
| Spot IDs | UUID | Non-enumerable shareable URLs |
| Style | Warm Café | User-selected via visual companion |
| Home layout (mobile) | Split map + draggable sheet | User-selected via visual companion |
| Home layout (desktop) | Full-bleed map + floating list panel | User-selected via visual companion |
| Spot selection | Mobile: check-in sheet over map; Desktop: panel drills into full detail (B+) | User-selected via visual companion 2026-06-07 |
| Map engine | MapLibre GL + OpenFreeMap (was Leaflet + OSM raster) | User-requested 2026-06-07; GL quality with zero tokens/caps — Mapbox key-rotation rejected (ToS) |
| Check-in input | Segmented rows + Submit | User-selected via visual companion |
| Map fallback | localStorage last-position → Manila | User-selected |
| Runtime/PM | Bun | User-requested; fast installs/scripts |
| Lint/format | Biome | User-requested; single tool replaces ESLint+Prettier |
| Unit runner | Vitest (via bun run), not bun test | Richer mocking/fixtures; bun is runner not test framework here |
| Execution | Hybrid: superpowers plan → Smithers pilot phases 1–3 | Durable runs + approval gates; zero-rework fallback to superpowers |
