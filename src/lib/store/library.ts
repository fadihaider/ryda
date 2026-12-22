"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { loadSettings } from "@/lib/rider-settings";
import { recomputeAll } from "./import";
import { listRides, type RideSummary } from "./rides";

/**
 * This browser's rides, for the screens that read them all.
 *
 * Rides can arrive from a background sync, and their stored figures go stale
 * when the rider's settings or the model change. The hook covers both: it
 * re-reads when something was written, and has stale rows re-derived, saying so
 * through `updating` for as long as old and new figures are mixed.
 */

export interface Updating {
  done: number;
  total: number;
}

const CHANGED = "ryda-library";

/** Call after writing rides, so every open screen reads them again. */
export function libraryChanged(): void {
  window.dispatchEvent(new Event(CHANGED));
}

/** Returns the unsubscribe, for an effect to hand back. */
export function onLibraryChange(listener: () => void): () => void {
  window.addEventListener(CHANGED, listener);
  return () => window.removeEventListener(CHANGED, listener);
}

let updating: Updating | null = null;
const listeners = new Set<() => void>();

function setUpdating(next: Updating | null) {
  updating = next;
  listeners.forEach((l) => l());
}

let running: Promise<void> | null = null;

/** Re-derive the rides whose figures came from other settings or another model. */
export function ensureCurrent(): Promise<void> {
  running ??= (async () => {
    try {
      let updated = 0;
      let last: number;
      do {
        const pass = await recomputeAll(loadSettings(), (done, total) => setUpdating({ done, total }), {
          all: false,
        });
        last = pass.updated;
        updated += last;
        // Again until a pass finds nothing: settings may have changed, or a ride
        // arrived, while it ran.
      } while (last > 0);
      if (updated > 0) libraryChanged();
    } finally {
      setUpdating(null);
      running = null;
    }
  })();
  return running;
}

export function useLibrary(): { rides: RideSummary[] | null; updating: Updating | null } {
  const [rides, setRides] = useState<RideSummary[] | null>(null);
  const progress = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => updating,
    () => null,
  );

  useEffect(() => {
    let live = true;
    const read = () => {
      listRides().then(
        (r) => live && setRides(r),
        () => live && setRides([]),
      );
      ensureCurrent().catch(() => {});
    };
    read();
    const unsubscribe = onLibraryChange(read);
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);

  return { rides, updating: progress };
}
