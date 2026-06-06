CREATE TYPE "public"."amenity_type" AS ENUM('cafe', 'library', 'coworking', 'other');--> statement-breakpoint
CREATE TYPE "public"."noise_status" AS ENUM('quiet', 'moderate', 'loud');--> statement-breakpoint
CREATE TYPE "public"."outlets_status" AS ENUM('yes', 'no');--> statement-breakpoint
CREATE TYPE "public"."seats_status" AS ENUM('empty', 'half', 'full');--> statement-breakpoint
CREATE TYPE "public"."spot_source" AS ENUM('osm', 'user');--> statement-breakpoint
CREATE TABLE "reports" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"spot_id" uuid NOT NULL,
	"seats" "seats_status" NOT NULL,
	"noise" "noise_status" NOT NULL,
	"outlets" "outlets_status" NOT NULL,
	"device_id" text,
	"ip_hash" text,
	"reporter_lat" double precision,
	"reporter_lon" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seeded_tiles" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"tile_key" text NOT NULL,
	"seeded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "spots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"osm_id" bigint,
	"osm_type" text,
	"source" "spot_source" DEFAULT 'osm' NOT NULL,
	"amenity" "amenity_type" DEFAULT 'other' NOT NULL,
	"name" text NOT NULL,
	"lat" double precision NOT NULL,
	"lon" double precision NOT NULL,
	"address" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "reports" ADD CONSTRAINT "reports_spot_id_spots_id_fk" FOREIGN KEY ("spot_id") REFERENCES "public"."spots"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "reports_spot_created_idx" ON "reports" USING btree ("spot_id","created_at");--> statement-breakpoint
CREATE INDEX "reports_created_idx" ON "reports" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "reports_iphash_created_idx" ON "reports" USING btree ("ip_hash","created_at") WHERE "reports"."ip_hash" is not null;--> statement-breakpoint
CREATE INDEX "reports_device_created_idx" ON "reports" USING btree ("device_id","created_at") WHERE "reports"."device_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "seeded_tiles_key_unique" ON "seeded_tiles" USING btree ("tile_key");--> statement-breakpoint
CREATE INDEX "seeded_tiles_seeded_idx" ON "seeded_tiles" USING btree ("seeded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "spots_osm_unique" ON "spots" USING btree ("osm_type","osm_id");--> statement-breakpoint
CREATE INDEX "spots_lat_lon_idx" ON "spots" USING btree ("lat","lon");