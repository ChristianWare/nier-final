// Link preview for this page (see src/lib/og/ogImage.tsx).
import { ogImage } from "@/lib/og/ogImage";
import { servicesData } from "@/lib/services";

export const alt = "Nier Transportation service";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Built ahead, like the pages, so each page's own photo can be read.
export function generateStaticParams() {
  return servicesData.map((s) => ({ slug: s.slug }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const service = servicesData.find((s) => s.slug === slug);
  return ogImage({
    background: service?.src,
    title: service?.title ?? "Our Services",
  });
}
