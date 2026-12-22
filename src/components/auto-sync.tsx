"use client";

import { useEffect } from "react";
import { syncQuietly } from "@/lib/sync/client";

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
    const run = () => {
      if (document.visibilityState === "visible" && due()) void syncQuietly();
    };
    run();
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
