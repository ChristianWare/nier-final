// Link preview for this page (see src/lib/og/ogImage.tsx).
import { ogImage } from "@/lib/og/ogImage";

export const alt = "Private Aviation & FBO Car Service | Nier Transportation";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return ogImage({
    background: "images/other/airport2.jpg",
    title: "Private Aviation & FBO Car Service",
  });
}
