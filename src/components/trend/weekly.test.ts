import { describe, expect, it } from "vitest";
import { addDays, trailingMean, weeklyTotals, weekStart, type WeekRide } from "./weekly";

const ride = (localDate: string, distanceMeters = 1000, zones: number[] | null = null): WeekRide => ({
  localDate,
  distanceMeters,
  movingSeconds: 60,
  elevationGainMeters: 10,
  load: 5,
  details: zones ? { peakHr: {}, bestTimes: {}, hrZoneSeconds: zones, track: null } : undefined,
});

describe("weekStart", () => {
  it("is the Monday, with Sunday closing the week", () => {
    expect(weekStart("2026-08-10")).toBe("2026-08-10");
    expect(weekStart("2026-08-16")).toBe("2026-08-10");
    expect(weekStart("2026-08-17")).toBe("2026-08-17");
  });

  it("reaches back across New Year", () => {
    expect(weekStart("2026-01-01")).toBe("2025-12-29");
    expect(addDays("2025-12-29", 7)).toBe("2026-01-05");
  });
});

describe("weeklyTotals", () => {
  it("keeps a week that crosses New Year whole", () => {
    const weeks = weeklyTotals([ride("2025-12-30"), ride("2026-01-02")], null, "2026-01-02");
    expect(weeks).toHaveLength(1);
    expect(weeks[0]).toMatchObject({ week: "2025-12-29", rides: 2, distanceMeters: 2000 });
  });

  it("has no gap or repeat over a clock change, and zero-fills empty weeks", () => {
    // UK clocks went forward on 2026-03-29, US on 2026-03-08.
    for (const [a, b] of [["2026-03-23", "2026-04-06"], ["2026-03-02", "2026-03-16"]]) {
      const weeks = weeklyTotals([ride(a), ride(b)], null, b);
      expect(weeks.map((w) => w.week)).toEqual([a, addDays(a, 7), b]);
      expect(weeks.map((w) => w.rides)).toEqual([1, 0, 1]);
    }
  });

  it("shows the whole of the week a range opens in", () => {
    const [first] = weeklyTotals([ride("2026-08-10"), ride("2026-08-14")], "2026-08-13", "2026-08-20");
    expect(first).toMatchObject({ week: "2026-08-10", rides: 2 });
  });

  it("starts at `from`, ignoring earlier rides, and runs to the week of `to`", () => {
    const weeks = weeklyTotals([ride("2026-08-01"), ride("2026-08-12")], "2026-08-10", "2026-08-25");
    expect(weeks.map((w) => [w.week, w.rides])).toEqual([
      ["2026-08-10", 1],
      ["2026-08-17", 0],
      ["2026-08-24", 0],
    ]);
  });

  it("adds zone time only from rides that have it", () => {
    const weeks = weeklyTotals(
      [ride("2026-08-10", 1, [1, 2, 3, 4, 5]), ride("2026-08-11", 1, [1, 1, 1, 1, 1]), ride("2026-08-12")],
      null,
      "2026-08-12",
    );
    expect(weeks[0].zoneSeconds).toEqual([2, 3, 4, 5, 6]);
  });

  it("is empty with no rides", () => {
    expect(weeklyTotals([], null, "2026-08-12")).toEqual([]);
  });
});

describe("trailingMean", () => {
  it("waits for three values in the window and drops those older than it", () => {
    const days = [0, 10, 20, 30, 100];
    expect(trailingMean(days, [1, 2, 3, 4, 10], 42)).toEqual([null, null, 2, 2.5, null]);
  });
});
