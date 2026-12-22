import { expect, test, vi } from "vitest";

vi.mock("@/db", () => ({ db: {}, schema: {} }));
const { parseStravaJson } = await import("./api");

test("ids too large for a number survive exactly", () => {
  const text = `{"id":3298137465912345678,"small":229781,"grade":4.5,"far":1e300,"name":"no 9999999999999999999"}`;
  expect(parseStravaJson(text)).toEqual({
    id: "3298137465912345678",
    small: 229781,
    grade: 4.5,
    far: "1e300",
    name: "no 9999999999999999999",
  });
});
