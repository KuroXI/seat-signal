# SeatSignal

SeatSignal is a crowd-sourced map that lets café and coworking visitors quickly
check seat availability, noise level, and outlet access at spots near them.
Reports expire after 90 minutes, so the map always reflects current conditions.

## Stack

| Layer | Technology |
|---|---|
| Framework | Next.js (App Router) + tRPC |
| Database | Drizzle ORM + Neon (serverless Postgres) |
| Map | Leaflet + OpenStreetMap / Overpass API |
| Runtime / tooling | Bun + Biome |

## Getting Started

```bash
bun install
cp .env.example .env.local   # fill in DATABASE_URL, IP_HASH_SALT, CRON_SECRET, etc.
```

Apply the database schema to your Neon branch (or any Postgres instance):

```bash
bun --env-file=.env.local run db:migrate
```

Start the dev server:

```bash
bun run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

| Command | What it does |
|---|---|
| `bun run dev` | Start Next.js dev server |
| `bun run build` | Production build |
| `bun run lint` | Biome check (format + lint) |
| `bun run format` | Biome format (write) |
| `bun run test` | Unit tests (Vitest) |
| `bun run test:integration` | Integration tests against a real DB (requires `DATABASE_URL_TEST`) |
| `bun run test:e2e` | Playwright end-to-end tests |
| `bun run db:generate` | Generate Drizzle migration files |
| `bun run db:migrate` | Apply pending migrations |

## Testing Notes

- Unit tests mock the database; no connection required.
- Integration tests require `DATABASE_URL_TEST` pointing to a Postgres instance
  with the schema applied. Run with `bun --env-file=.env.local run test:integration`.
- E2E tests (Playwright) write to the dev database and leave data that the
  90-minute TTL will clean up automatically.

## Deploy

The app targets Vercel Hobby tier. Import the GitHub repo on vercel.com, set the
env vars listed in `.env.example` for Production, and deploy. The `vercel.json`
cron schedules `/api/cron/cleanup` daily at 03:00 UTC to prune expired rows.
Vercel injects `Authorization: Bearer $CRON_SECRET` automatically.

See `docs/superpowers/plans/2026-06-07-seatsignal-ship.md` Task 4 for the full
deploy checklist including the WAF rate-limit rule.

## Attribution

Map tiles © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).
Spot data sourced from the Overpass API under the
[ODbL](https://opendatacommons.org/licenses/odbl/). Use of OSM/Overpass data is
subject to the [OpenStreetMap Acceptable Use Policy](https://operations.osmfoundation.org/policies/api/).

## License

See `LICENSE`.
