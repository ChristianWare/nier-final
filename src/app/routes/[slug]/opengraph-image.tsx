// Link preview for this page (see src/lib/og/ogImage.tsx).
import { ogImage } from "@/lib/og/ogImage";
import { routesData } from "@/lib/routes";

export const alt = "Nier Transportation route";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Built ahead, like the pages, so each page's own photo can be read.
export function generateStaticParams() {
  return routesData.map((r) => ({ slug: r.slug }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const route = routesData.find((r) => r.slug === slug);
  return ogImage({
    background: undefined,
    title: route ? `${route.origin} to ${route.destination}` : "Popular Routes",
  });
}
