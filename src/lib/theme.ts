"use client";

import { useSyncExternalStore } from "react";
import { THEME_STORAGE_KEY } from "./theme-init";

export type Theme = "light" | "dark";

const CHANGED = "ryda-theme";

const current = (): Theme =>
  document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";

export function setTheme(theme: Theme): void {
  document.documentElement.setAttribute("data-theme", theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Private mode: the choice just won't outlive the page.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/**
 * The theme on screen. Canvases and maps read their colours once, when they are
 * drawn, so anything drawing one has to be redrawn when this changes.
 */
export function useTheme(): Theme {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener(CHANGED, listener);
      return () => window.removeEventListener(CHANGED, listener);
    },
    current,
    () => "dark",
  );
}

/** The value of a design token right now, for code that draws on a canvas. */
export function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
