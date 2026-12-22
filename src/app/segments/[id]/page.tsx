import { SegmentView } from "@/components/segments/segment-view";

export const metadata = { title: "Segment · Ryda" };

export default async function SegmentPage({ params }: PageProps<"/segments/[id]">) {
  const { id } = await params;
  return <SegmentView id={id} />;
}
