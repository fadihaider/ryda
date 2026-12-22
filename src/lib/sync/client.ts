import { buildPowerCurve } from "@/lib/analysis/curve";
import { analyseRide } from "@/lib/analysis/analyse";
import { rideDetails } from "@/lib/analysis/details";
import { isSameRide } from "@/lib/rides/match";
import {
  deleteStravaCopy,
  getStreams,
  listRides,
  saveRide,
  updateRideDetails,
  type RideSummary,
} from "@/lib/store/rides";
import { dismissedRides, forgetDismissals } from "@/lib/store/dismissed";
import { ensureCurrent, libraryChanged } from "@/lib/store/library";
import { decodeStreams, encodeStreams, type PushedRide, type WireRide, type WireStreams } from "./wire";
import { markUnsent, reconcileSettings } from "./settings";

/**
 * Two-way sync between this browser and the account.
 *
 * The local store stays the source of truth for reading — every screen already
 * reads IndexedDB, and going through the network to draw a chart would make the
 * app worse. The server is durability and a second device: somewhere the rides
 * survive clearing site data, and somewhere an iOS app can read them.
 *
 * Reconciliation is by ride id, which is derived from start time and duration.
 * Two devices that import the same file independently converge on the same row
 * rather than two, and there is nothing to merge because a ride is immutable
 * once recorded.
 *
 * Rides the server fetched from Strava follow two extra rules. The server is
 * authoritative for them — one missing there was deleted or replaced, and goes
 * here too rather than being uploaded back — and a file for the same ride
 * always replaces them, on the server as well as here.
 */

export interface SyncProgress {
  phase: "push" | "pull";
  done: number;
  total: number;
  name: string;
}

export interface SyncResult {
  pushed: number;
  pulled: number;
  /** Strava copies removed here because the server no longer has them. */
  removed: number;
  failed: { id: string; reason: string }[];
}

function toPushedRide(summary: RideSummary): PushedRide {
  return {
    id: summary.id,
    name: summary.name,
    startedAt: summary.startedAt,
    localDate: summary.localDate,
    sport: summary.sport,
    hasMeasuredPower: summary.hasMeasuredPower,
    devices: summary.devices,
    reportedCalories: summary.reportedCalories,
  };
}

export async function fetchRemoteRides(): Promise<{ userId: string; rides: WireRide[] }> {
  const res = await fetch("/api/rides");
  if (res.status === 401) throw new Error("not signed in");
  if (!res.ok) throw new Error(`could not list rides (${res.status})`);
  return (await res.json()) as { userId: string; rides: WireRide[] };
}

/** The account this browser's rides are kept in step with. */
const ACCOUNT_KEY = "ryda-account";

export class OtherAccountError extends Error {
  constructor() {
    super("this browser's rides belong to another account");
    this.name = "OtherAccountError";
  }
}

export interface SyncOptions {
  onProgress?: (progress: SyncProgress) => void;
  /** Nobody asked for this one, so rides removed from this browser stay out. */
  automatic?: boolean;
  /** Merge this browser's rides into the account even if they came from another. */
  adopt?: boolean;
}

let last: Promise<unknown> = Promise.resolve();

/**
 * One sync at a time. An import, the Strava panel and the page opening can each
 * ask for one, and two at once would both upload the same rides. A later caller
 * waits its turn rather than sharing the run in progress, which may already be
 * past the rides it was called for.
 */
export function sync(options: SyncOptions = {}): Promise<SyncResult> {
  const run = last.then(() => runSync(options));
  last = run.catch(() => {});
  return run;
}

async function runSync({ onProgress, automatic, adopt }: SyncOptions): Promise<SyncResult> {
  const { userId, rides: remote } = await fetchRemoteRides();
  // Before anything moves in either direction: a browser two people sign in on
  // must not hand one of them the other's rides.
  const account = localStorage.getItem(ACCOUNT_KEY);
  if (account !== null && account !== userId) {
    if (!adopt && (await listRides()).length > 0) throw new OtherAccountError();
    markUnsent(false);
  }
  localStorage.setItem(ACCOUNT_KEY, userId);

  // Before any ride moves too. Rides pulled down are analysed with these.
  const settings = await reconcileSettings();
  const listed = await listRides();
  const remoteIds = new Set(remote.map((r) => r.id));
  const byId = new Map(remote.map((r) => [r.id, r]));
  const result: SyncResult = { pushed: 0, pulled: 0, removed: 0, failed: [] };

  // A Strava copy the server no longer holds was deleted on Strava, retagged
  // as something other than a ride, or replaced by a file. Uploading it back
  // would resurrect it as if it were a file.
  const local: RideSummary[] = [];
  for (const r of listed) {
    if (r.source === "strava" && !remoteIds.has(r.id)) {
      await deleteStravaCopy(r.id);
      result.removed++;
    } else {
      local.push(r);
    }
  }
  const localIds = new Set(local.map((r) => r.id));
  const localFiles = local.filter((r) => r.source !== "strava");

  // Files the server lacks, files imported again since it last had them, and
  // files whose server copy is still Strava's.
  const toPush = localFiles.filter(
    (r) => r.unsent || !remoteIds.has(r.id) || byId.get(r.id)?.origin === "strava",
  );

  // Name, link and Strava's figure follow the server, where Strava's renames
  // and deletions arrive.
  for (const r of local) {
    const there = byId.get(r.id);
    if (!there || r.unsent) continue;
    const { name, stravaActivityId, stravaAverageWatts } = there;
    if (
      r.name !== name ||
      (r.stravaActivityId ?? null) !== stravaActivityId ||
      (r.stravaAverageWatts ?? null) !== stravaAverageWatts
    ) {
      await updateRideDetails(r.id, { name, stravaActivityId, stravaAverageWatts });
    }
  }

  for (let i = 0; i < toPush.length; i++) {
    const summary = toPush[i];
    onProgress?.({ phase: "push", done: i + 1, total: toPush.length, name: summary.name });
    try {
      const stored = await getStreams(summary.id);
      if (!stored) throw new Error("streams missing locally");
      const res = await fetch("/api/rides", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ride: toPushedRide(summary),
          streams: encodeStreams(stored.streams, stored.meta),
        }),
      });
      if (!res.ok) throw new Error(`server said ${res.status}`);
      await updateRideDetails(summary.id, { unsent: false });
      result.pushed++;
    } catch (e) {
      result.failed.push({ id: summary.id, reason: reasonOf(e) });
    }
  }

  // The server dropped its Strava copy of anything just uploaded as a file;
  // drop this browser's copy too rather than waiting for the next sync.
  const uploaded = toPush.filter((r) => !result.failed.some((f) => f.id === r.id));
  for (const r of local) {
    if (r.source === "strava" && uploaded.some((f) => f.id !== r.id && isSameRide(f, r))) {
      await deleteStravaCopy(r.id);
      result.removed++;
    }
  }

  // Rides removed from this browser stay out of it until someone asks for a sync.
  const dismissed = automatic ? dismissedRides() : new Set<string>();
  if (!automatic) forgetDismissals();

  // A Strava copy of a ride this browser holds as a file is about to be
  // superseded by that file; pulling it down would only duplicate the ride.
  const toPull = remote.filter(
    (r) =>
      !localIds.has(r.id) &&
      !dismissed.has(r.id) &&
      !(r.origin === "strava" && localFiles.some((f) => isSameRide(f, r))),
  );
  for (let i = 0; i < toPull.length; i++) {
    const ride = toPull[i];
    onProgress?.({ phase: "pull", done: i + 1, total: toPull.length, name: ride.name });
    try {
      const res = await fetch(`/api/rides/${encodeURIComponent(ride.id)}/streams`);
      if (!res.ok) throw new Error(`server said ${res.status}`);
      const wire = (await res.json()) as WireStreams;
      const { streams, meta } = decodeStreams(wire);

      // Metrics are recomputed from the streams rather than trusted from the
      // wire. The rider's mass and threshold live on this device, and the model
      // itself changes — a ride pulled down should read the way it would if the
      // file had been imported here.
      const { watts, summary } = analyseRide(streams, meta, settings);

      await saveRide({
        curve: buildPowerCurve(watts).watts,
        origin: {
          source: ride.origin,
          stravaActivityId: ride.stravaActivityId,
          stravaAverageWatts: ride.stravaAverageWatts,
        },
        ride: {
          streams,
          meta,
          name: ride.name,
          startedAt: ride.startedAt,
          sport: ride.sport,
          hasMeasuredPower: ride.hasMeasuredPower,
          devices: ride.devices,
          gapSeconds: 0,
          reported: {},
        },
        summary: {
          ...summary,
          details: rideDetails(streams, settings),
          reportedCalories: ride.reportedCalories ?? null,
        },
      });
      result.pulled++;
    } catch (e) {
      result.failed.push({ id: ride.id, reason: reasonOf(e) });
    }
    // Yield so the progress UI can paint between rides.
    await new Promise((r) => setTimeout(r, 0));
  }

  return result;
}

function reasonOf(e: unknown): string {
  return e instanceof Error ? e.message : "unknown error";
}

/**
 * Sync without being asked, and without saying so.
 *
 * Called after an import so a ride reaches the phone without anyone having to
 * remember a second step. Importing and syncing being separate actions is how a
 * re-import that picked up a device's calorie figure sat in one browser while
 * every other device kept showing the derived one.
 *
 * Silent by design: it must never interrupt an import, and it does nothing at
 * all when signed out, which is a supported way to use this app rather than an
 * error.
 */
export async function syncQuietly(): Promise<void> {
  try {
    await sync({ automatic: true });
    libraryChanged();
    await ensureCurrent();
  } catch {
    // Signed out, offline, or another account's browser. The Sync button on the
    // account page remains the deliberate path; this is only an accelerator.
  }
}
