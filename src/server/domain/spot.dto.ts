import type { Spot } from "@/server/db/schema";
import type { AggregatedStatus } from "@/server/domain/status";

export type SpotWithStatusDTO = {
  id: string;
  name: string;
  amenity: Spot["amenity"];
  source: Spot["source"];
  lat: number;
  lon: number;
  address: string | null;
  status: AggregatedStatus | null;
};

// Explicit field picks — never spread a row into a DTO. The Report row carries
// abuse columns (deviceId, ipHash, reporter coords) and the same discipline
// applies to every DTO in this directory.
export function toSpotDTO(
  spot: Spot,
  status: AggregatedStatus | null,
): SpotWithStatusDTO {
  return {
    id: spot.id,
    name: spot.name,
    amenity: spot.amenity,
    source: spot.source,
    lat: spot.lat,
    lon: spot.lon,
    address: spot.address,
    status,
  };
}
