"use client";

import { useEffect } from "react";
import { pushQuietly } from "@/lib/sync/client";
import { reconcileSettings } from "@/lib/sync/settings";
import { ensureCurrent } from "@/lib/store/library";

const LAST_RUN_KEY = "ryda-last-auto-sync";
const INTERVAL_MS = 10 * 60_000;

/**
 * Brings this browser up to date when the site is opened or returned to.
 *
 * Strava delivers a ride to the server minutes after it ends. Without this it
 * would sit there until someone pressed Sync on the account page.
 */
export function AutoSync() {
  useEffect(() => {
    const run = async () => {
      if (document.visibilityState !== "visible" || !due()) return;
      try {
        await pushQuietly(await reconcileSettings());
        await ensureCurrent();
      } catch {
        // Offline or signed out. The account page has the deliberate version.
      }
    };
    void run();
    document.addEventListener("visibilitychange", run);
    return () => document.removeEventListener("visibilitychange", run);
  }, []);
  return null;
}

/** True at most once per interval, across every tab. */
function due(): boolean {
  try {
    const last = Number(localStorage.getItem(LAST_RUN_KEY));
    if (Date.now() - last < INTERVAL_MS) return false;
    localStorage.setItem(LAST_RUN_KEY, String(Date.now()));
    return true;
  } catch {
    return false;
  }
}
