/**
 * Rides removed from this browser that the account still has.
 *
 * Removing a ride here has only ever removed it here. Now that the site syncs
 * itself on opening, the ride would be back within minutes, so what was removed
 * is remembered until the rider asks for a sync.
 */
const KEY = "ryda-dismissed";

export function dismissedRides(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}

export function dismissRides(ids: string[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...dismissedRides(), ...ids]));
  } catch {
    // Private mode: the ride may come back at the next sync.
  }
}

export function forgetDismissals(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
