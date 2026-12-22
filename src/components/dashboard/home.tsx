"use client";

import { useState } from "react";
import { ImportSurface } from "@/components/ride/import-surface";
import { Empty } from "@/components/ui";
import { useLibrary } from "@/lib/store/library";
import { Dashboard } from "./dashboard";

/** The dashboard, or a way to get a first ride in. */
export function Home() {
  const { rides, updating } = useLibrary();
  // Saving the first ride fills the library while that ride is still open.
  const [reading, setReading] = useState(false);

  if (rides === null) return <Empty>Loading your rides…</Empty>;
  if (rides.length > 0 && !reading) return <Dashboard rides={rides} updating={updating} />;
  return <ImportSurface welcome onOpenChange={setReading} />;
}
