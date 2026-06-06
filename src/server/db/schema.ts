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
    osmId: bigint("osm_id", { mode: "number" }),
    osmType: text("osm_type"),
    source: sourceEnum("source").notNull().default("osm"),
    amenity: amenityEnum("amenity").notNull().default("other"),
    name: text("name").notNull(),
    lat: doublePrecision("lat").notNull(),
    lon: doublePrecision("lon").notNull(),
    address: text("address"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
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
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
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
    seededAt: timestamp("seeded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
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
