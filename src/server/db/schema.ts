import { isNotNull } from "drizzle-orm";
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

export const amenityEnum = pgEnum("amenity_type", [
  "cafe",
  "library",
  "coworking",
  "other",
]);
export const seatsEnum = pgEnum("seats_status", ["empty", "half", "full"]);
export const noiseEnum = pgEnum("noise_status", ["quiet", "moderate", "loud"]);
export const outletsEnum = pgEnum("outlets_status", ["yes", "no"]);
export const sourceEnum = pgEnum("spot_source", ["osm", "user"]);

export const spots = pgTable(
  "spots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    osmId: bigint("osm_id", { mode: "number" }), // OSM ids ~1e10 — safely below 2^53
    osmType: text("osm_type"),
    source: sourceEnum("source").notNull().default("osm"),
    amenity: amenityEnum("amenity").notNull().default("other"),
    name: text("name").notNull(),
    lat: doublePrecision("lat").notNull(),
    lon: doublePrecision("lon").notNull(),
    address: text("address"),
    // Salted hash of the creator's IP for user-added spots (rate limiting). Never serialized.
    createdIpHash: text("created_ip_hash"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    // NULL,NULL rows (user-added spots) never collide: Postgres UNIQUE treats NULLs
    // as distinct. Do NOT "fix" with NULLS NOT DISTINCT — that would break user spots.
    uniqueIndex("spots_osm_unique").on(t.osmType, t.osmId),
    // Composite btree serves lat-range + lon-filter; adequate at MVP scale.
    // Revisit (PostGIS gist or two single-column indexes) if bbox scans slow down.
    index("spots_lat_lon_idx").on(t.lat, t.lon),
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
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("reports_spot_created_idx").on(t.spotId, t.createdAt),
    index("reports_created_idx").on(t.createdAt),
    index("reports_iphash_created_idx")
      .on(t.ipHash, t.createdAt)
      .where(isNotNull(t.ipHash)),
    index("reports_device_created_idx")
      .on(t.deviceId, t.createdAt)
      .where(isNotNull(t.deviceId)),
  ],
);

export const seededTiles = pgTable(
  "seeded_tiles",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    tileKey: text("tile_key").notNull(),
    seededAt: timestamp("seeded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("seeded_tiles_key_unique").on(t.tileKey),
    // Used by the daily cleanup cron to prune tiles older than the TTL.
    index("seeded_tiles_seeded_idx").on(t.seededAt),
  ],
);

export type Spot = typeof spots.$inferSelect;
export type NewSpot = typeof spots.$inferInsert;
export type Report = typeof reports.$inferSelect;
export type NewReport = typeof reports.$inferInsert;
export type SeededTile = typeof seededTiles.$inferSelect;
