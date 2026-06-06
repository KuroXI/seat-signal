import type { Bbox } from "@/lib/geo";
import { type OverpassPlace, parseOverpassJSON } from "./overpass.parse";

const TIMEOUT_MS = 8_000;

export function buildOverpassQuery(bbox: Bbox): string {
  const b = `(${bbox.south},${bbox.west},${bbox.north},${bbox.east})`;
  return [
    "[out:json][timeout:8];",
    "(",
    `  node["amenity"~"^(cafe|library)$"]${b};`,
    `  way["amenity"~"^(cafe|library)$"]${b};`,
    `  node["amenity"="coworking_space"]${b};`,
    `  way["amenity"="coworking_space"]${b};`,
    `  node["shop"="coffee"]${b};`,
    `  way["shop"="coffee"]${b};`,
    `  node["amenity"="restaurant"]["cuisine"~"coffee_shop"]${b};`,
    `  way["amenity"="restaurant"]["cuisine"~"coffee_shop"]${b};`,
    ");",
    "out center tags;",
  ].join("\n");
}

export class OverpassClient {
  constructor(
    private readonly baseUrl: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs: number = TIMEOUT_MS,
  ) {}

  async fetchStudySpots(bbox: Bbox): Promise<OverpassPlace[]> {
    const res = await this.fetchFn(this.baseUrl, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        // Overpass usage policy asks for an identifying User-Agent.
        "User-Agent": "SeatSignal/0.1 (crowdsourced study-spot finder)",
      },
      body: buildOverpassQuery(bbox),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`Overpass request failed: ${res.status}`);
    }
    return parseOverpassJSON(await res.json());
  }
}
