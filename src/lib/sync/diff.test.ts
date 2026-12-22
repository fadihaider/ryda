import { describe, expect, test } from "vitest";
import { differs } from "./diff";

const remote = { name: "Afternoon Ride", reportedCalories: 4491 };

describe("differs", () => {
  test("an unchanged ride is not pushed again", () => {
    // Without this every sync would send the whole library, forever.
    expect(differs({ ...remote }, remote)).toBe(false);
    expect(differs({ ...remote, reportedCalories: 4491.02 }, remote)).toBe(false);
  });

  test("a rename is a change", () => {
    expect(differs({ ...remote, name: "Big one" }, remote)).toBe(true);
  });

  test("a device calorie figure the server lacks is a change", () => {
    // A re-import finds total_calories in the file, and sync has to carry it up
    // to a ride the server already has.
    expect(differs(remote, { ...remote, reportedCalories: null })).toBe(true);
  });

  test("a figure that is absent and one that is null are the same", () => {
    const none = { name: remote.name, reportedCalories: null };
    expect(differs(none, { name: remote.name } as typeof remote)).toBe(false);
  });
});
