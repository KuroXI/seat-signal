import { describe, expect, it } from "vitest";
import { freshnessLabel, isStaleDisplay } from "@/lib/freshness";

const NOW = new Date("2026-06-06T12:00:00Z");
const ago = (min: number) => new Date(NOW.getTime() - min * 60_000);

describe("freshnessLabel", () => {
  it("under a minute → 'just now'", () => {
    expect(freshnessLabel(ago(0.5), NOW)).toBe("just now");
  });
  it("minutes", () => {
    expect(freshnessLabel(ago(4), NOW)).toBe("4 min ago");
  });
  it("hours past 60 min", () => {
    expect(freshnessLabel(ago(61), NOW)).toBe("1 hr ago");
    expect(freshnessLabel(ago(150), NOW)).toBe("2 hr ago");
  });
});

describe("isStaleDisplay", () => {
  it("fresh under 60 min", () => {
    expect(isStaleDisplay(ago(59), NOW)).toBe(false);
  });
  it("stale at/after 60 min", () => {
    expect(isStaleDisplay(ago(60), NOW)).toBe(true);
  });
});
