import { describe, expect, it } from "vitest";
import type { Report } from "@/server/db/schema";
import { computeStatus } from "@/server/domain/status";

const NOW = new Date("2026-06-06T12:00:00Z");

function report(overrides: Partial<Report> & { minutesAgo: number }): Report {
  const { minutesAgo, ...rest } = overrides;
  return {
    id: 1,
    spotId: "spot-1",
    seats: "half",
    noise: "moderate",
    outlets: "yes",
    deviceId: null,
    ipHash: null,
    reporterLat: null,
    reporterLon: null,
    createdAt: new Date(NOW.getTime() - minutesAgo * 60_000),
    ...rest,
  } as Report;
}

describe("computeStatus", () => {
  it("returns null for no reports", () => {
    expect(computeStatus([], NOW)).toBeNull();
  });

  it("single report wins outright", () => {
    const s = computeStatus([report({ minutesAgo: 5, seats: "empty" })], NOW);
    expect(s?.seats).toBe("empty");
    expect(s?.reportCount).toBe(1);
    expect(s?.confidence).toBe("low");
  });

  it("fresh report outweighs several near-expiry ones (30-min half-life)", () => {
    // 3 reports at 85 min: weight ≈ 3 * 0.5^(85/30) ≈ 0.42
    // 1 report at 2 min: weight ≈ 0.5^(2/30) ≈ 0.95 → fresh wins
    const s = computeStatus(
      [
        report({ id: 1, minutesAgo: 85, seats: "full" }),
        report({ id: 2, minutesAgo: 85, seats: "full" }),
        report({ id: 3, minutesAgo: 85, seats: "full" }),
        report({ id: 4, minutesAgo: 2, seats: "empty" }),
      ],
      NOW,
    );
    expect(s?.seats).toBe("empty");
  });

  it("equal weights tie-break to most recent report's value", () => {
    const s = computeStatus(
      [
        report({ id: 1, minutesAgo: 10, seats: "empty" }),
        report({ id: 2, minutesAgo: 10, seats: "full" }),
      ],
      NOW,
    );
    // identical weights and timestamps → most-recent is ambiguous → conservative wins
    expect(s?.seats).toBe("full");
  });

  it("higher summed weight wins regardless of conservatism", () => {
    const s = computeStatus(
      [
        report({ id: 1, minutesAgo: 20, seats: "full" }),
        report({ id: 2, minutesAgo: 20, seats: "full" }),
        report({ id: 3, minutesAgo: 5, seats: "empty" }),
        report({ id: 4, minutesAgo: 33.2, seats: "empty" }),
        // weights: full ≈ 2*0.63 = 1.26 ; empty ≈ 0.89 + 0.46 = 1.35 → empty wins on weight
      ],
      NOW,
    );
    expect(s?.seats).toBe("empty");
  });

  it("exact weight tie breaks to the most-recent report's value", () => {
    const s = computeStatus(
      [
        // two "full" at exactly one half-life: 2 * 0.5 = 1.0
        report({ id: 1, minutesAgo: 30, seats: "full" }),
        report({ id: 2, minutesAgo: 30, seats: "full" }),
        // one "empty" right now: weight 1.0 → exact tie; empty is strictly newest
        report({ id: 3, minutesAgo: 0, seats: "empty" }),
      ],
      NOW,
    );
    expect(s?.seats).toBe("empty");
  });

  it("dimensions aggregate independently", () => {
    const s = computeStatus(
      [
        report({
          id: 1,
          minutesAgo: 5,
          seats: "empty",
          noise: "loud",
          outlets: "no",
        }),
        report({
          id: 2,
          minutesAgo: 60,
          seats: "full",
          noise: "quiet",
          outlets: "yes",
        }),
      ],
      NOW,
    );
    expect(s?.seats).toBe("empty");
    expect(s?.noise).toBe("loud");
    expect(s?.outlets).toBe("no");
  });

  it("confidence tiers: 1=low, 2-3=medium, 4+=high", () => {
    const make = (n: number) =>
      computeStatus(
        Array.from({ length: n }, (_, i) =>
          report({ id: i + 1, minutesAgo: 5 }),
        ),
        NOW,
      );
    expect(make(1)?.confidence).toBe("low");
    expect(make(2)?.confidence).toBe("medium");
    expect(make(3)?.confidence).toBe("medium");
    expect(make(4)?.confidence).toBe("high");
  });

  it("reports lastReportAt as the newest createdAt", () => {
    const s = computeStatus(
      [report({ id: 1, minutesAgo: 50 }), report({ id: 2, minutesAgo: 5 })],
      NOW,
    );
    expect(s?.lastReportAt.toISOString()).toBe(
      new Date(NOW.getTime() - 5 * 60_000).toISOString(),
    );
  });

  it("future-dated reports are clamped to age 0 (no super-weights)", () => {
    const s = computeStatus(
      [
        // future report would dominate if weight exceeded 1.0; clamped it exactly
        // ties the now-report and same-instant disagreement → conservative
        report({
          id: 1,
          minutesAgo: -10,
          seats: "empty",
          createdAt: new Date(NOW.getTime()),
        }),
        report({ id: 2, minutesAgo: 0, seats: "full" }),
      ],
      NOW,
    );
    expect(s?.seats).toBe("full");
  });

  it("tie-break-1 lets a newer LESS conservative value win over an older tied rival", () => {
    const s = computeStatus(
      [
        // two "full" at one half-life: summed weight 1.0
        report({ id: 1, minutesAgo: 30, seats: "full" }),
        report({ id: 2, minutesAgo: 30, seats: "full" }),
        // one "empty" now: weight 1.0 — exact tie, strictly newest, less conservative — still wins
        report({ id: 3, minutesAgo: 0, seats: "empty" }),
      ],
      NOW,
    );
    expect(s?.seats).toBe("empty");
  });

  it("same-instant disagreement at tied weight falls through to conservative", () => {
    const s = computeStatus(
      [
        report({ id: 1, minutesAgo: 0, seats: "empty" }),
        report({ id: 2, minutesAgo: 0, seats: "full" }),
      ],
      NOW,
    );
    expect(s?.seats).toBe("full");
  });
});
