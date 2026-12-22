"use client";

import { setTheme, useTheme } from "@/lib/theme";

export function ThemeToggle({ className = "btn ghost small" }: { className?: string }) {
  const theme = useTheme();
  return (
    <button className={className} onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
      {theme === "dark" ? "☀︎ Light" : "☾ Dark"}
    </button>
  );
}
