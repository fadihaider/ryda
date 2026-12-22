import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A stand-in for the query builder: every call in the chain returns the same
// object, and awaiting it yields the next canned result. The route's queries
// are issued in a fixed order, which is what the tests below queue.
const results: unknown[][] = [];
const chain: Record<string, unknown> = {};
for (const m of ["select", "selectDistinct", "from", "leftJoin", "innerJoin", "where", "orderBy", "limit"]) {
  chain[m] = () => chain;
}
chain.then = (resolve: (v: unknown) => void) => resolve(results.shift() ?? []);

vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  return { db: chain, schema };
});
vi.mock("@/lib/rides/server-store", () => ({ savedRiderSettings: async () => null }));

const { GET } = await import("./route");

const KEY = "k".repeat(40);
const call = (headers: Record<string, string> = {}, search = "") =>
  GET(new Request(`https://x.test/api/export/wall${search}`, { headers }));
const authed = (search = "") => call({ authorization: `Bearer ${KEY}` }, search);

const ride = {
  id: "r1",
  name: "Morning",
  startedAt: new Date("2026-07-20T15:00:00Z"),
  localDate: "2026-07-20",
  durationSeconds: 4000,
  movingSeconds: 3600,
  distanceMeters: 36000,
  elevationGainMeters: 120,
  meanHeartRate: 140,
  load: 55.5,
  loadSource: "heartrate",
  updatedAt: new Date("2026-12-20T20:00:00Z"),
  analysisKey: "k1",
  sampleCount: 3600,
  hasStreams: true,
  hasGps: true,
  effortsSyncedAt: null,
  // Columns a careless pass-through would leak.
  userId: "user-secret",
  email: "a@b.test",
  devices: ["Garmin Edge"],
  reportedCalories: 900,
  weightedPower: 200,
  stravaActivityId: 99,
};

describe("wall export", () => {
  beforeEach(() => {
    results.length = 0;
    vi.stubEnv("WALL_EXPORT_KEY", KEY);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("answers 401 for a missing, short, wrong or unconfigured key", async () => {
    const short = "s".repeat(31);
    vi.stubEnv("WALL_EXPORT_KEY", short);
    const withShortKey = await call({ authorization: `Bearer ${short}` });
    vi.stubEnv("WALL_EXPORT_KEY", KEY);
    const answers = [
      await call(),
      await call({ authorization: `Bearer ${KEY.slice(1)}` }),
      await call({ authorization: `Bearer ${"x".repeat(40)}` }),
      await call({ authorization: KEY }),
      withShortKey,
    ];
    vi.stubEnv("WALL_EXPORT_KEY", "");
    answers.push(await call({ authorization: "Bearer " }));
    expect(answers.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401]);
    expect(results).toEqual([]);
  });

  it("opens with the right key, and never caches", async () => {
    results.push([{ userId: "u1" }], [ride], [], [{ lastRunAt: new Date("2026-12-22T10:00:00Z") }]);
    const res = await authed("?today=2026-07-22");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    const body = await res.json();
    expect(body.today).toBe("2026-07-22");
    expect(body.lastSyncAt).toBe("2026-12-22T10:00:00.000Z");
    // First ride day to today, a dense series.
    expect(body.fitness.at(0).date).toBe("2026-07-20");
    expect(body.fitness.at(-1).date).toBe("2026-07-22");
  });

  it("sends only the allowlisted ride fields", async () => {
    results.push([{ userId: "u1" }], [ride], [], []);
    const body = await (await authed("?today=2026-07-22")).json();
    expect(Object.keys(body.rides[0]).sort()).toEqual(
      [
        "distanceMeters",
        "effortsSynced",
        "elapsedSeconds",
        "elevationGainMeters",
        "hasGps",
        "id",
        "load",
        "loadSource",
        "localDate",
        "meanHeartRate",
        "meanSpeedMetersPerSecond",
        "movingSeconds",
        "name",
        "revision",
        "samplesSynced",
        "startedAt",
      ].sort(),
    );
    expect(JSON.stringify(body)).not.toMatch(/user-secret|a@b\.test|Garmin|900|weightedPower|stravaActivityId/);
  });

  it("sends only the allowlisted effort fields", async () => {
    const effort = {
      rideId: "r1",
      segmentId: "s1",
      name: "Hill",
      city: "Calgary",
      distanceMeters: 800,
      meanGrade: 6.2,
      elapsedSeconds: 190,
      startedAtLocal: "2026-07-20T09:10:00Z",
      heartRate: 170,
      userId: "user-secret",
    };
    results.push([{ userId: "u1" }], [ride], [effort], []);
    const body = await (await authed("?today=2026-07-22")).json();
    expect(Object.keys(body.efforts[0]).sort()).toEqual(
      ["city", "distanceMeters", "elapsedSeconds", "meanGrade", "name", "rideId", "segmentId", "startLocal"].sort(),
    );
  });

  it("answers 409 rather than guess when two riders have rides", async () => {
    results.push([{ userId: "u1" }, { userId: "u2" }]);
    const res = await authed();
    expect(res.status).toBe(409);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });

  it("refuses an empty ride id and an unknown ride", async () => {
    results.push([{ userId: "u1" }]);
    expect((await authed("?ride=")).status).toBe(400);
    results.push([{ userId: "u1" }], [], []);
    expect((await authed("?ride=nope")).status).toBe(404);
  });

  it("ignores a far-future today", async () => {
    results.push([{ userId: "u1" }], [ride], [], []);
    const body = await (await authed("?today=9999-12-31")).json();
    expect(body.today).not.toBe("9999-12-31");
    expect(body.fitness.length).toBeLessThan(1000);
  });

  it("answers one ride's channels as base64, and null zones without settings", async () => {
    const bytes = new Uint8Array([0, 0, 128, 63, 0, 0, 0, 64]);
    results.push([{ sampleCount: 2, time: bytes, heartrate: bytes }], [{ altitudeSource: "gps", speedIsDerived: false }]);
    results.push([{ userId: "u1" }]);
    // queue order: rider lookup first, then the two ride queries
    results.unshift(results.pop()!);
    const res = await authed("?ride=r1");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe("r1");
    expect(body.sampleCount).toBe(2);
    expect(Object.keys(body.channels).sort()).toEqual(["heartrate", "time"]);
    expect(Buffer.from(body.channels.time, "base64").length).toBe(8);
    expect(body.heartRateZoneSeconds).toBeNull();
  });
});
