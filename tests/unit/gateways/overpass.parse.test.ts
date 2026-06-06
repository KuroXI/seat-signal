import { describe, expect, it } from "vitest";
import { parseOverpassJSON } from "@/server/gateways/overpass.parse";
import fixture from "../../fixtures/overpass-response.json";

describe("parseOverpassJSON", () => {
  const places = parseOverpassJSON(fixture);

  it("parses a named node with direct coordinates", () => {
    const cafe = places.find((p) => p.osmId === 1234567890);
    expect(cafe).toEqual({
      osmId: 1234567890,
      osmType: "node",
      name: "Kape Tala",
      lat: 14.5991,
      lon: 120.9839,
      amenity: "cafe",
      address: "Taft Avenue",
    });
  });

  it("parses a way using its center coordinates", () => {
    const lib = places.find((p) => p.osmId === 987654321);
    expect(lib?.osmType).toBe("way");
    expect(lib?.lat).toBe(14.6012);
    expect(lib?.lon).toBe(120.989);
    expect(lib?.amenity).toBe("library");
    expect(lib?.address).toBeNull();
  });

  it("maps coworking_space to the coworking amenity", () => {
    expect(places.find((p) => p.osmId === 444555666)?.amenity).toBe(
      "coworking",
    );
  });

  it("skips unnamed elements", () => {
    expect(places.find((p) => p.osmId === 111222333)).toBeUndefined();
  });

  it("skips ways without center coordinates", () => {
    expect(places.find((p) => p.osmId === 777888999)).toBeUndefined();
  });

  it("returns empty array for empty elements", () => {
    expect(parseOverpassJSON({ elements: [] })).toEqual([]);
  });

  it("tolerates missing elements key", () => {
    expect(parseOverpassJSON({})).toEqual([]);
  });

  it("parses a shop=coffee node as amenity cafe", () => {
    const place = places.find((p) => p.osmId === 222333444);
    expect(place).toBeDefined();
    expect(place?.amenity).toBe("cafe");
    expect(place?.name).toBe("Beans & Pages");
  });

  it("parses a restaurant with cuisine=coffee_shop as amenity cafe", () => {
    const place = places.find((p) => p.osmId === 333444555);
    expect(place).toBeDefined();
    expect(place?.amenity).toBe("cafe");
    expect(place?.name).toBe("Brew Bistro");
  });
});
