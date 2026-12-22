"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { Card, Empty, Page, PageHeader, UpdatingNote } from "@/components/ui";
import { clock, day, km } from "@/lib/format";
import { useLibrary } from "@/lib/store/library";
import { average, fastest, findRoutes } from "./groups";
import { RouteShape } from "./route-shape";

export function RoutesView() {
  const router = useRouter();
  const { rides, updating } = useLibrary();
  const routes = useMemo(() => (rides ? findRoutes(rides) : []), [rides]);

  return (
    <Page>
      <PageHeader title="Routes" sub="Rides on the same course, found from the shape of their tracks (direction matters)" />
      <UpdatingNote updating={updating} />
      {rides === null ? (
        <Empty>Loading your rides…</Empty>
      ) : routes.length === 0 ? (
        <Empty>
          {rides.length === 0
            ? "No rides saved yet. Import some on the Import page."
            : "No repeated routes yet. A route is two or more rides over the same course."}
        </Empty>
      ) : (
        <Card flush>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th style={{ width: 56 }}>
                    <span className="sr-only">Shape</span>
                  </th>
                  <th>Route</th>
                  <th className="num">Rides</th>
                  <th className="num">Distance</th>
                  <th className="num">Elevation</th>
                  <th className="num">Best time</th>
                  <th className="num">Last ridden</th>
                </tr>
              </thead>
              <tbody>
                {routes.map((route) => {
                  return (
                    <tr
                      key={route.id}
                      className="click"
                      onClick={() => router.push(`/routes/${route.id}`)}
                    >
                      <td>
                        <RouteShape track={route.rides[0].details!.track!} />
                      </td>
                      <td className="name">
                        <Link href={`/routes/${route.id}`} onClick={(e) => e.stopPropagation()}>{route.name}</Link>
                      </td>
                      <td className="num">{route.rides.length}</td>
                      <td className="num">{km(average(route, "distanceMeters"))} km</td>
                      <td className="num">
                        {Math.round(average(route, "elevationGainMeters")).toLocaleString("en-GB")} m
                      </td>
                      <td className="num">{clock(fastest(route).movingSeconds)}</td>
                      <td className="num muted">
                        {day(route.rides[route.rides.length - 1].localDate)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </Page>
  );
}
