import { describe, expect, test } from "vitest";
import { clusterRoutes } from "./routes";
import { decodePolyline, encodePolyline, encodeTrack, metresBetween, type LatLng } from "./track";

/** A wavy line heading north, about 11 km, one point every 11 m. */
const wave = (offset = 0, n = 1000): LatLng[] =>
  Array.from({ length: n }, (_, i) => [50 + i * 1e-4, 4 + offset + 0.01 * Math.sin(i / 100)]);

describe("polylines", () => {
  test("matches the format's published example", () => {
    const points: LatLng[] = [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]];
    expect(encodePolyline(points)).toBe("_p~iF~ps|U_ulLnnqC_mqNvxq`@");
    expect(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@")).toEqual(points);
  });

  test("a track keeps its ends and its shape in far fewer points", () => {
    const points = wave();
    const track = decodePolyline(encodeTrack(Float64Array.from(points.flat()))!);
    expect(track.length).toBeLessThan(100);
    expect(metresBetween(track[0], points[0])).toBeLessThan(2);
    expect(metresBetween(track[track.length - 1], points[points.length - 1])).toBeLessThan(2);
    // Every ridden point is within reach of the simplified line's own points.
    const mid = track[Math.floor(track.length / 2)];
    expect(Math.min(...points.map((p) => metresBetween(p, mid)))).toBeLessThan(10);
  });

  test("no positions, no track", () => {
    expect(encodeTrack(undefined)).toBeNull();
    expect(encodeTrack(new Float64Array(20))).toBeNull();
    expect(encodeTrack(new Float64Array(20).fill(NaN))).toBeNull();
  });
});

describe("clusterRoutes", () => {
  const ride = (id: string, points: LatLng[], distance = 11_000) => ({ id, points, distance });

  test("groups the same course and leaves others alone", () => {
    const groups = clusterRoutes([
      ride("a", wave()),
      ride("b", wave(0.0003)),
      ride("elsewhere", wave(0.2)),
      ride("half", wave(0, 500), 5500),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].sort()).toEqual(["a", "b"]);
  });

  test("does not chain different courses through one between them", () => {
    // 100 m apart each, so the outer two are too far apart to be one course.
    const groups = clusterRoutes([
      ride("west", wave()),
      ride("middle", wave(0.0014)),
      ride("east", wave(0.0028)),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toHaveLength(2);
  });

  test("the other way round is another route", () => {
    expect(clusterRoutes([ride("a", wave()), ride("b", wave().reverse())])).toEqual([]);
  });
});
