import { expect, test } from "vitest";
import { movingOnly } from "./zones";

test("movingOnly drops stops and missing values", () => {
  const time = Array.from({ length: 6 }, (_, i) => i);
  const distance = time.map((t) => t * 8);
  const paused = Uint8Array.from([0, 0, 0, 0, 1, 0]);
  const values = [100, NaN, 102, 103, 104, 105];
  expect([...movingOnly(values, distance, time, paused)]).not.toContain(104);
  expect([...movingOnly(values, distance, time, paused)].some(Number.isNaN)).toBe(false);
  expect([...movingOnly(values, distance, time, paused)]).toContain(102);
});
