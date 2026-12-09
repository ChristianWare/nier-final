// Link preview for a blog post (see src/lib/og/ogImage.tsx): the post's
// cover, the Nier logo and the post's title.
import { ogImage } from "@/lib/og/ogImage";
import { getAllPosts, getPostBySlug } from "@/lib/blog";

export const alt = "Nier Transportation blog post";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Built ahead, like the pages, so each page's own photo can be read.
export function generateStaticParams() {
  return getAllPosts().map((post) => ({ slug: post.slug.current }));
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = getPostBySlug(slug);
  return ogImage({
    background: post?.coverImage?.src,
    title: post?.title ?? "The Nier Blog",
  });
}
