// Link preview for this page (see src/lib/og/ogImage.tsx).
import { ogImage } from "@/lib/og/ogImage";
import { locationPageCities } from "@/lib/cities";

export const alt = "Nier Transportation car service";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Built ahead, like the pages, so each page's own photo can be read.
export function generateStaticParams() {
  return locationPageCities.map((c) => ({ city: c.slug }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ city: string }>;
}) {
  const { city } = await params;
  const c = locationPageCities.find((x) => x.slug === city);
  return ogImage({
    background: c?.src,
    title: c ? `${c.name} Car Service` : "Service Areas",
  });
}
