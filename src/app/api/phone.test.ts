import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, type RiderSettings } from "@/lib/rider-settings";

/**
 * What the iPhone app reads, asked of the real routes about made-up rides.
 *
 * `npm run ios:demo` runs this with WRITE_IOS_DEMO set, which also writes the
 * answers to ios/Demo. The app's demo mode shows them and RydaKit's tests decode
 * them, so the phone is checked against what these routes really send.
 */

// Every call in the query chain returns the same object, and awaiting it yields
// the next canned result. Each route issues its queries in a fixed order.
const results: unknown[][] = [];
const chain: Record<string, unknown> = {};
for (const m of ["select", "from", "leftJoin", "where", "orderBy", "limit"]) chain[m] = () => chain;
chain.then = (resolve: (v: unknown) => void) => resolve(results.shift() ?? []);

let saved: RiderSettings | null = null;

vi.mock("@/db", async () => ({ db: chain, schema: await import("@/db/schema") }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => ({ id: "demo" }) }));
vi.mock("@/lib/rides/server-store", async (original) => ({
  ...(await original<object>()),
  savedRiderSettings: async () => saved,
}));

const { madeUpRows, RIDER, TODAY, WITH_SAMPLES } = await import("../../../ios/Demo/made-up-rides");
const { GET: summary } = await import("./summary/route");
const { GET: trend } = await import("./trend/route");
const { GET: rides } = await import("./rides/route");
const { GET: streams } = await import("./rides/[id]/streams/route");
const { GET: riderSettings } = await import("./rider-settings/route");

type Rows = ReturnType<typeof madeUpRows>;
const request = (path: string) => new Request(`https://x.test${path}`);

async function answers(settings: RiderSettings | null, rows: Rows, withSamples = WITH_SAMPLES) {
  saved = settings;
  const all = rows.map((r) => r.ride);
  const out: Record<string, unknown> = {};

  results.push(all, settings ? [settings] : []);
  out["summary"] = await (await summary(request(`/api/summary?today=${TODAY}`))).json();
  results.length = 0;
  results.push(all);
  out["trend"] = await (await trend(request(`/api/trend?days=1825&today=${TODAY}`))).json();
  results.push(rows.map(({ ride }) => ({ ride, watts: null, metered: null })));
  out["rides"] = await (await rides(request("/api/rides"))).json();
  out["rider-settings"] = await (await riderSettings(request("/api/rider-settings"))).json();
  for (const { ride, stored } of rows.slice(0, withSamples)) {
    results.push([stored], [ride]);
    const response = await streams(
      request(`/api/rides/${ride.id}/streams?include=power&maxSamples=700`),
      { params: Promise.resolve({ id: ride.id }) },
    );
    out[`streams-${ride.id}`] = await response.json();
  }
  return out;
}

/* eslint-disable @typescript-eslint/no-explicit-any -- JSON, read as a client would */
let full: Record<string, any>;
let unset: Record<string, any>;
let empty: Record<string, any>;
let noHeart: Record<string, any>;

beforeAll(async () => {
  full = await answers(RIDER, madeUpRows(RIDER));
  unset = await answers(null, madeUpRows(DEFAULT_SETTINGS));
  empty = await answers(RIDER, []);
  // The newest ride is the one without heart rate, which is what a widget shows.
  noHeart = await answers(RIDER, madeUpRows(RIDER).slice(1), 0);

  if (!process.env.WRITE_IOS_DEMO) return;
  for (const [scenario, files] of Object.entries({ full, unset, empty, "no-heart": noHeart })) {
    const dir = fileURLToPath(new URL(`../../../ios/Demo/${scenario}/`, import.meta.url));
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (const [name, body] of Object.entries(files)) {
      writeFileSync(`${dir}${name}.json`, `${JSON.stringify(body)}\n`);
    }
  }
});

describe("what the phone reads", () => {
  it("describes the latest ride by heart rate, and keeps every older field", () => {
    expect(full["summary"].latestRide).toMatchObject({
      id: "demo-hills",
      loadSource: "heart-rate",
      hasMeasuredPower: false,
    });
    expect(full["summary"].latestRide.meanHeartRate).toBeGreaterThan(100);
    // Read by app versions already on a phone, which fail without them.
    expect(Object.keys(full["summary"].latestRide)).toEqual(
      expect.arrayContaining([
        "id", "name", "startedAt", "distanceKm", "movingSeconds",
        "elevationGainMeters", "weightedPower", "load", "calories",
      ]),
    );
  });

  it("sends a ride's highest and sustained heart rates", () => {
    const { heartRate, channels, fullSampleCount } = full["streams-demo-hills"];
    expect(heartRate.peaks.map((p: any) => p.seconds)).toEqual([10, 60, 300, 600, 1200, 1800, 3600]);
    // A longer window can never hold a higher mean, and none can beat the maximum.
    const bpm = [heartRate.max, ...heartRate.peaks.map((p: any) => p.bpm)];
    expect(bpm).toEqual([...bpm].sort((a, b) => b - a));
    // From every sample, not the thinned-out ones sent for the chart.
    expect(channels.heartrate).toBeDefined();
    expect(fullSampleCount).toBeGreaterThan(700);
  });

  it("sends null heart rate for a ride recorded without it", () => {
    const body = full["streams-demo-no-heart"];
    expect(body.heartRate).toBeNull();
    expect(body.zones.heartRate).toBeNull();
    expect(body.channels.heartrate).toBeUndefined();
    expect(body.analysis.loadSource).toBe("power");
    expect(noHeart["summary"].latestRide).toMatchObject({ meanHeartRate: null, loadSource: "power" });
  });

  it("still sends heart rate for a ride that never moved", () => {
    const body = full["streams-demo-no-power"];
    expect(body.heartRate.max).toBeGreaterThan(100);
    expect(body.analysis.meanPower).toBe(0);
  });

  it("falls back to load from power with no threshold set", () => {
    expect(unset["summary"].latestRide.loadSource).toBe("power");
    expect(unset["streams-demo-hills"].zones.heartRate).toBeNull();
    expect(unset["streams-demo-hills"].heartRate.max).toBeGreaterThan(100);
    expect(unset["rider-settings"].source).toBe("default");
  });

  it("answers an account with no rides", () => {
    expect(empty["summary"]).toEqual({ hasRides: false });
    expect(empty["trend"]).toEqual({ hasRides: false, series: [] });
    expect(empty["rides"].rides).toEqual([]);
  });
});
