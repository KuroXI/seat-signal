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
    const tags = el.tags ?? {};
    const amenity: Spot["amenity"] =
      AMENITY_MAP[tags.amenity ?? ""] ??
      (tags.shop === "coffee"
        ? "cafe"
        : tags.amenity === "restaurant" && /coffee/.test(tags.cuisine ?? "")
          ? "cafe"
          : "other");
    places.push({
      osmId: el.id,
      osmType: el.type,
      name,
      lat,
      lon,
      amenity,
      address: tags["addr:street"] ?? null,
    });
  }
  return places;
}
