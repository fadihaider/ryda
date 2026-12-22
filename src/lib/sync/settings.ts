import {
  DEFAULT_SETTINGS,
  loadSettings,
  sanitise,
  saveSettings,
  type RiderSettings,
} from "@/lib/rider-settings";
import type { RiderSettingsResponse } from "@/app/api/rider-settings/route";

/**
 * Keep the rider's numbers on the server as well as in this browser.
 *
 * The app stays local-first — it works signed out, and localStorage remains the
 * copy every screen reads — but the server needs these to compute estimated
 * power for a client that has no physics of its own.
 *
 * Failures are swallowed on purpose. Saving your weight must not fail because
 * the network is down: the save is marked unsent, and the next sync carries it
 * up instead of replacing it with the account's older copy.
 */
export async function pushSettings(settings: RiderSettings): Promise<void> {
  markUnsent(true);
  try {
    const res = await fetch("/api/rider-settings", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(settings),
    });
    // Signed out is not unsent: signing in later has its own rule below. And a
    // save made since this one was sent still has to go.
    const latest = JSON.stringify(loadSettings()) === JSON.stringify(sanitise(settings));
    if (res.status === 401 || (res.ok && latest)) markUnsent(false);
  } catch {
    // Offline. Not worth interrupting a save.
  }
}

const UNSENT_KEY = "ryda-rider-unsent";
const PUSH_DELAY_MS = 1000;
let pending: ReturnType<typeof setTimeout> | undefined;

/**
 * Push once the rider has stopped typing. Every push has the server re-derive
 * every ride, and "105" passes through 1 and 10 on the way.
 */
export function pushSettingsSoon(settings: RiderSettings): void {
  markUnsent(true);
  clearTimeout(pending);
  pending = setTimeout(() => void pushSettings(settings), PUSH_DELAY_MS);
}

export function markUnsent(unsent: boolean): void {
  try {
    if (unsent) localStorage.setItem(UNSENT_KEY, "1");
    else localStorage.removeItem(UNSENT_KEY);
  } catch {}
}

function hasUnsent(): boolean {
  try {
    return localStorage.getItem(UNSENT_KEY) !== null;
  } catch {
    return false;
  }
}

/**
 * Reconcile this browser's settings with the account's, before a sync.
 *
 * Order matters and is not symmetric. If the server has nothing, this browser's
 * settings are the only real ones and go up — skipping that step is what leaves
 * an existing user's estimates silently falling back to a 75 kg stranger on
 * their phone. If the server has something, it wins, because it is the copy
 * every device shares and the one the server computed stored metrics with.
 *
 * The exception is a server row nobody ever filled in: `configured: false` means
 * defaults were written by some earlier client, and real local settings beat it.
 */
export async function reconcileSettings(): Promise<RiderSettings> {
  const local = loadSettings();
  if (hasUnsent()) {
    await pushSettings(local);
    return local;
  }

  let remote: RiderSettingsResponse | null = null;
  try {
    const res = await fetch("/api/rider-settings");
    if (res.ok) remote = (await res.json()) as RiderSettingsResponse;
  } catch {
    return local;
  }
  if (!remote) return local;
  // Edited while that was on its way: the edit is newer than the answer.
  if (hasUnsent()) return loadSettings();

  const serverHasReal = remote.source === "saved" && remote.settings.configured;
  if (serverHasReal) {
    saveSettings(remote.settings);
    return remote.settings;
  }

  if (local.configured) {
    await pushSettings(local);
    return local;
  }

  // Neither side has been filled in. Nothing to reconcile, and writing defaults
  // to the server would only make them look deliberate.
  return DEFAULT_SETTINGS;
}
