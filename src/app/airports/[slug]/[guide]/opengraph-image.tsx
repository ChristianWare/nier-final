// Link preview for this page (see src/lib/og/ogImage.tsx).
import { ogImage } from "@/lib/og/ogImage";
import { airportGuides, getAirportGuide } from "@/lib/airportGuides";

export const alt = "Nier Transportation Sky Harbor guide";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Built ahead, like the pages, so each page's own photo can be read.
export function generateStaticParams() {
  return airportGuides.map((g) => ({ slug: g.airportSlug, guide: g.slug }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string; guide: string }>;
}) {
  const { slug, guide } = await params;
  const g = getAirportGuide(slug, guide);
  return ogImage({
    background: g?.hero?.poster ?? "videos/phx-poster.png",
    title: g ? `Sky Harbor ${g.shortName}` : "Sky Harbor Guide",
  });
}
