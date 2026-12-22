"use client";

import Link from "next/link";
import { useMemo } from "react";
import { Page, PageHeader, Panel, UpdatingNote } from "@/components/ui";
import { clock, day, km } from "@/lib/format";
import { useLibrary } from "@/lib/store/library";
import { fastest, findRoutes } from "./groups";
import { RouteShape } from "./route-shape";

export function RoutesView() {
  const { rides, updating } = useLibrary();
  const routes = useMemo(() => (rides ? findRoutes(rides) : []), [rides]);

  return (
    <Page>
      <PageHeader title="Routes">
        Rides over the same course, found from the shape of their tracks. Direction counts.
      </PageHeader>
      <UpdatingNote updating={updating} />
      {rides === null ? (
        <p className="text-[13px] text-ink-muted">Loading your rides…</p>
      ) : routes.length === 0 ? (
        <p className="max-w-prose text-[13px] leading-relaxed text-ink-secondary">
          {rides.length === 0
            ? "No rides saved yet. Import some from the library."
            : "No route has been ridden twice yet. A route is two or more rides over the same course."}
        </p>
      ) : (
        <Panel title={`${routes.length} route${routes.length === 1 ? "" : "s"}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-[13px]">
              <thead>
                <tr className="bg-surface-2 text-left text-[11px] uppercase tracking-wide text-ink-muted">
                  <th className="w-[60px] px-4 py-2 font-medium">
                    <span className="sr-only">Shape</span>
                  </th>
                  <th className="px-3 py-2 font-medium">Route</th>
                  <th className="px-3 py-2 text-right font-medium">Distance</th>
                  <th className="px-3 py-2 text-right font-medium">Ridden</th>
                  <th className="px-3 py-2 text-right font-medium">Best moving time</th>
                  <th className="px-4 py-2 text-right font-medium">Last ridden</th>
                </tr>
              </thead>
              <tbody>
                {routes.map((route) => {
                  const distance =
                    route.rides.reduce((sum, r) => sum + r.distanceMeters, 0) / route.rides.length;
                  return (
                    <tr key={route.id} className="border-t border-hairline">
                      <td className="px-4 py-2">
                        <RouteShape track={route.rides[0].details!.track!} />
                      </td>
                      <td className="px-3 py-2.5">
                        <Link href={`/routes/${route.id}`} className="text-ink hover:underline">
                          {route.name}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-right text-ink-secondary">{km(distance)} km</td>
                      <td className="px-3 py-2.5 text-right text-ink-secondary">
                        {route.rides.length} times
                      </td>
                      <td className="px-3 py-2.5 text-right text-ink">
                        {clock(fastest(route).movingSeconds)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-ink-secondary">
                        {day(route.rides[route.rides.length - 1].localDate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </Page>
  );
}
