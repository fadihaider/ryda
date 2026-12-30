import { analyseRide } from "@/lib/analysis/analyse";
import type { RideMeta, RideStreams } from "@/lib/analysis/types";
import type { RiderSettings } from "@/lib/rider-settings";
import { analysisColumns } from "@/lib/rides/server-store";

/**
 * Rides nobody rode, for looking at the iPhone app without anybody's account.
 *
 * A rider with a chosen power is sent round a made-up loop with made-up hills,
 * and speed and heart rate follow from that. Seeded, so every run is the same.
 */

export const TODAY = "2026-12-30";

export const RIDER: RiderSettings = {
  riderKg: 72,
  bikeKg: 9,
  positionId: "hoods",
  surfaceId: "road",
  ftp: 230,
  lthr: 161,
  maxHr: 173,
  restingHr: 52,
  sex: "M",
  configured: true,
};

interface Plan {
  id: string;
  name: string;
  sport?: string;
  date: string;
  km: number;
  /** Mean height of the hills, metres. Zero for the trainer. */
  hills: number;
  /** Target watts on the flat, and on the climbs. */
  watts: [number, number];
  heart?: boolean;
  meter?: boolean;
  gps?: boolean;
  /** Minutes stopped with the recording paused, half-way round. */
  stop?: number;
  /** The bike never moves: heart rate and nothing to estimate power from. */
  still?: number;
}

const HILLS: Omit<Plan, "id" | "date"> = { name: "Saturday mountain ride", km: 69, hills: 210, watts: [165, 235], heart: true, stop: 12 };
const LOOP: Omit<Plan, "id" | "date"> = { name: "Morning hill loop", km: 34, hills: 90, watts: [175, 250], heart: true };
const RIVER: Omit<Plan, "id" | "date"> = { name: "River path endurance", km: 60, hills: 12, watts: [150, 160], heart: true };
const GRAVEL: Omit<Plan, "id" | "date"> = { name: "Gravel explore", sport: "gravel_ride", km: 41, hills: 60, watts: [160, 220] };

/** Newest first, as the server lists them. The first five have samples. */
const PLANS: Plan[] = [
  { id: "demo-hills", date: "2026-12-27", ...HILLS },
  { id: "demo-no-heart", date: "2026-12-26", ...GRAVEL },
  { id: "demo-meter", date: "2026-12-23", name: "Threshold intervals", km: 38, hills: 25, watts: [190, 255], heart: true, meter: true },
  { id: "demo-no-power", date: "2026-12-21", name: "Spin bike, 45 minutes", sport: "indoor_cycling", km: 0, hills: 0, watts: [0, 0], heart: true, gps: false, still: 45 },
  { id: "demo-river", date: "2026-12-19", ...RIVER },
  ...[
    ["2026-12-16", LOOP], ["2026-12-13", HILLS], ["2026-12-11", LOOP], ["2026-12-08", GRAVEL], ["2026-12-05", HILLS],
    ["2026-12-02", LOOP], ["2026-11-28", HILLS], ["2026-11-26", RIVER], ["2026-11-22", HILLS], ["2026-11-19", LOOP],
    ["2026-11-17", LOOP], ["2026-11-14", HILLS], ["2026-11-10", RIVER], ["2026-11-07", HILLS], ["2026-11-04", LOOP],
    ["2026-10-31", GRAVEL], ["2026-10-25", HILLS], ["2026-10-22", LOOP], ["2026-10-18", RIVER], ["2026-10-10", HILLS],
    ["2026-10-06", LOOP], ["2026-09-27", HILLS], ["2026-09-23", LOOP], ["2026-09-19", RIVER], ["2026-09-12", HILLS],
    ["2026-09-09", LOOP], ["2026-08-30", HILLS], ["2026-08-25", LOOP], ["2026-08-22", RIVER], ["2026-08-15", HILLS],
  ].map(([date, plan]) => ({ ...(plan as typeof HILLS), id: `demo-${date}`, date: date as string })),
];

const G = 9.81;
const MASS = RIDER.riderKg + RIDER.bikeKg;

/** Small, seeded, and the same in every engine. */
function noise(seed: number) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) >>> 0;
    return a / 2 ** 32 - 0.5;
  };
}

function ride(plan: Plan, seed: number): { streams: RideStreams; meta: RideMeta } {
  const jitter = noise(seed);
  const out = {
    time: [] as number[],
    distance: [] as number[],
    altitude: [] as number[],
    latlng: [] as number[],
    speed: [] as number[],
    heartrate: [] as number[],
    cadence: [] as number[],
    power: [] as number[],
    paused: [] as number[],
  };
  const length = plan.km * 1000;
  const altitudeAt = (d: number) => {
    const t = (d / length) * 2 * Math.PI;
    return 60 + plan.hills * (1.1 - Math.cos(2 * t) + 0.35 * Math.sin(5 * t + 1) + 0.12 * Math.sin(17 * t)) * 0.8;
  };
  // A lopsided loop, so the map is not a circle.
  const placeAt = (d: number) => {
    const t = (d / length) * 2 * Math.PI;
    const r = (length / 2 / Math.PI / 111_000) * (0.82 + 0.16 * Math.sin(3 * t) + 0.07 * Math.cos(7 * t) + 0.02 * Math.sin(23 * t));
    return [45.36 + r * Math.sin(t), -72.55 + (r * 1.42 * Math.cos(t))];
  };

  let d = 0;
  let v = 4;
  let beats = 92;
  let paused = 0;
  const stopAt = length / 2;
  const push = (watts: number, isPaused: boolean) => {
    const [lat, lng] = plan.km > 0 ? placeAt(d) : [0, 0];
    out.time.push(out.time.length);
    out.distance.push(d);
    out.altitude.push(plan.km > 0 ? altitudeAt(d) + jitter() * 0.2 : 0);
    out.latlng.push(lat, lng);
    out.speed.push(isPaused ? 0 : v);
    out.heartrate.push(isPaused ? 0 : beats + jitter() * 2);
    out.cadence.push(isPaused || watts < 20 ? 0 : 84 + (watts - 180) / 12 + jitter() * 5);
    out.power.push(isPaused ? 0 : watts);
    out.paused.push(isPaused ? 1 : 0);
  };

  if (plan.still) {
    for (let i = 0; i < plan.still * 60; i++) {
      const target = 128 + 22 * Math.sin(i / 260) + (i / (plan.still * 60)) * 10;
      beats += (target - beats) / 45;
      push(0, false);
    }
  } else {
    while (d < length) {
      if (plan.stop && d >= stopAt && paused < plan.stop * 60) {
        paused++;
        push(0, true);
        beats = 105;
        v = 2;
        continue;
      }
      const grade = (altitudeAt(d + 15) - altitudeAt(d - 15)) / 30;
      const climbing = Math.min(1, Math.max(0, grade / 0.03));
      const target = grade < -0.025 ? 0 : plan.watts[0] + (plan.watts[1] - plan.watts[0]) * climbing;
      const interval = plan.meter && d > 9000 && d < 30_000 ? (Math.floor(d / 3000) % 2 ? 55 : -40) : 0;
      const watts = target === 0 ? 0 : Math.max(0, target + interval + jitter() * 24);
      const drag = 0.5 * 1.2 * 0.34 * v * v;
      const resist = MASS * G * (grade + 0.005);
      v = Math.min(16.5, Math.max(1.8, v + ((watts * 0.975) / v - drag - resist) / MASS));
      d += v;
      // Heart rate follows effort slowly, and creeps up over the ride.
      const settled = 92 + 0.265 * Math.min(watts, 330) + (d / length) * 7;
      beats += (settled - beats) / (settled > beats ? 32 : 55);
      push(watts, false);
    }
  }

  const n = out.time.length;
  return {
    meta: { n, altitudeSource: "barometric" },
    streams: {
      time: Float64Array.from(out.time),
      distance: Float64Array.from(out.distance),
      altitude: Float64Array.from(out.altitude),
      latlng: plan.gps === false ? undefined : Float64Array.from(out.latlng),
      speed: plan.still ? undefined : Float32Array.from(out.speed),
      heartrate: plan.heart ? Float32Array.from(out.heartrate) : undefined,
      cadence: plan.still ? undefined : Float32Array.from(out.cadence),
      power: plan.meter ? Float32Array.from(out.power) : undefined,
      paused: plan.stop ? Uint8Array.from(out.paused) : undefined,
      speedIsDerived: false,
    },
  };
}

const bytes = (view: ArrayBufferView | undefined) =>
  view ? new Uint8Array(view.buffer, view.byteOffset, view.byteLength) : null;

/** The rows the database would hold for these rides, under these settings. */
export function madeUpRows(settings: RiderSettings) {
  return PLANS.map((plan, i) => {
    const { streams, meta } = ride(plan, i + 1);
    const { summary } = analyseRide(streams, meta, settings);
    return {
      ride: {
        ...analysisColumns(summary),
        id: plan.id,
        userId: "demo",
        name: plan.name,
        startedAt: new Date(`${plan.date}T16:${String(10 + (i % 5) * 9).padStart(2, "0")}:00Z`),
        localDate: plan.date,
        sport: plan.sport ?? "cycling",
        sampleCount: meta.n,
        altitudeSource: meta.altitudeSource,
        speedIsDerived: false,
        hasMeasuredPower: plan.meter === true,
        devices: ["Made-up head unit"],
        reportedCalories: null as number | null,
        source: "file" as const,
        stravaActivityId: null as number | null,
      },
      stored: {
        rideId: plan.id,
        userId: "demo",
        sampleCount: meta.n,
        time: bytes(streams.time),
        distance: bytes(streams.distance),
        altitude: bytes(streams.altitude),
        latlng: bytes(streams.latlng),
        speed: bytes(streams.speed),
        heartrate: bytes(streams.heartrate),
        cadence: bytes(streams.cadence),
        power: bytes(streams.power),
        temperature: null,
        paused: bytes(streams.paused),
      },
    };
  });
}

/** How many of the newest rides get their samples written out. */
export const WITH_SAMPLES = 5;
