import { describe, expect, it, vi } from "vitest";
import {
  buildOverpassQuery,
  OverpassClient,
} from "@/server/gateways/overpass.client";

const BBOX = { south: 14.6, west: 120.95, north: 14.65, east: 121.0 };

function okResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200 });
}

describe("buildOverpassQuery", () => {
  it("includes the bbox in south,west,north,east order and the amenity filters", () => {
    const q = buildOverpassQuery(BBOX);
    expect(q).toContain("(14.6,120.95,14.65,121)");
    expect(q).toContain('"amenity"~"^(cafe|library)$"');
    expect(q).toContain('"amenity"="coworking_space"');
    expect(q).toContain("out center tags");
  });

  it("includes shop=coffee and cuisine~coffee_shop filters", () => {
    const q = buildOverpassQuery(BBOX);
    expect(q).toContain('"shop"="coffee"');
    expect(q).toContain('"cuisine"~"coffee_shop"');
  });
});

describe("OverpassClient", () => {
  it("POSTs the query with a descriptive User-Agent and parses the response", async () => {
    const fetchFn = vi.fn().mockResolvedValue(
      okResponse({
        elements: [
          {
            type: "node",
            id: 42,
            lat: 14.61,
            lon: 120.96,
            tags: { amenity: "cafe", name: "Testpresso" },
          },
        ],
      }),
    );
    const client = new OverpassClient(
      "https://overpass.test/api",
      fetchFn as typeof fetch,
    );
    const places = await client.fetchStudySpots(BBOX);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe("https://overpass.test/api");
    expect(init.method).toBe("POST");
    expect(init.headers["User-Agent"]).toMatch(/SeatSignal/);
    expect(init.body).toContain("(14.6,120.95,14.65,121)");
    expect(init.signal).toBeInstanceOf(AbortSignal);

    expect(places).toHaveLength(1);
    expect(places[0]?.name).toBe("Testpresso");
  });

  it("throws on non-200 responses", async () => {
    const fetchFn = vi
      .fn()
      .mockResolvedValue(new Response("rate limited", { status: 429 }));
    const client = new OverpassClient(
      "https://overpass.test/api",
      fetchFn as typeof fetch,
    );
    await expect(client.fetchStudySpots(BBOX)).rejects.toThrow(/429/);
  });

  it("propagates fetch failures (timeouts, network errors)", async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValue(new Error("The operation timed out"));
    const client = new OverpassClient(
      "https://overpass.test/api",
      fetchFn as typeof fetch,
    );
    await expect(client.fetchStudySpots(BBOX)).rejects.toThrow(/timed out/);
  });
});
