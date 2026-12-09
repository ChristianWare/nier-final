// Link preview for this page (see src/lib/og/ogImage.tsx).
import { ogImage } from "@/lib/og/ogImage";
import { fleetData } from "@/lib/data";

export const alt = "Nier Transportation fleet";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Built ahead, like the pages, so each page's own photo can be read.
export function generateStaticParams() {
  return fleetData.map((f) => ({ slug: f.slug }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const v = fleetData.find((f) => f.slug === slug);
  return ogImage({
    background: undefined,
    title: v?.title ?? "Our Fleet",
  });
}
