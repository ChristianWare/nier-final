// Link preview for this page (see src/lib/og/ogImage.tsx).
import { ogImage } from "@/lib/og/ogImage";
import { airportsData } from "@/lib/airports";

export const alt = "Nier Transportation airport car service";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Built ahead, like the pages, so each page's own photo can be read.
export function generateStaticParams() {
  return airportsData.map((a) => ({ slug: a.slug }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const airport = airportsData.find((a) => a.slug === slug);
  return ogImage({
    // The airports' own pictures are their logos, so a photo instead.
    background:
      slug === "phx-sky-harbor"
        ? "images/other/skyHarborii.jpg"
        : "images/other/airport2.jpg",
    title: airport ? `${airport.name} Car Service` : "Arizona Airports",
  });
}
