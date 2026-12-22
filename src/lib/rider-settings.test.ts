import { expect, test } from "vitest";
import { DEFAULT_SETTINGS, sanitise } from "./rider-settings";

test("sanitise stores beats and watts whole, and leaves mass alone", () => {
  const s = sanitise({ ...DEFAULT_SETTINGS, lthr: 168.4, ftp: 230.5, riderKg: 71.3 });
  expect(s).toMatchObject({ lthr: 168, ftp: 231, riderKg: 71.3 });
});
