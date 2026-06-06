// Live smoke: seeds a small Manila bbox from real Overpass, then lists it back.
// Run: bun --conditions react-server --env-file=.env.local scripts/smoke-spots.ts
// (react-server condition required — imported modules carry `server-only` guards)
import { createTRPCContext } from "@/server/api/context";
import { appRouter } from "@/server/api/root";

const ctx = await createTRPCContext({ headers: new Headers() });
const caller = appRouter.createCaller(ctx);

const viewport = { south: 14.58, west: 120.97, north: 14.6, east: 121.0, zoom: 15 };

const seed = await caller.spots.seedViewport(viewport);
console.log("seedViewport:", seed);

const spots = await caller.spots.getInViewport(viewport);
console.log(`getInViewport: ${spots.length} spots`);
console.log(
  spots
    .slice(0, 5)
    .map((s) => `${s.name} (${s.amenity})`)
    .join("\n"),
);

if (spots.length > 0) {
  // biome-ignore lint/style/noNonNullAssertion: guarded by length check
  const detail = await caller.spots.getById({ id: spots[0]!.id });
  console.log("getById:", detail?.name, "status:", detail?.status);
}

const again = await caller.spots.seedViewport(viewport);
console.log("seedViewport again (must be cached):", again);
if (!again.cached) throw new Error("tile cache failed: second seed was not cached");
