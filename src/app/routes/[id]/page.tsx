import { RouteView } from "@/components/routes/route-view";

export const metadata = { title: "Route · Ryda" };

export default async function RoutePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RouteView id={id} />;
}
