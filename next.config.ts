import type { NextConfig } from "next";
import bundleAnalyzer from "@next/bundle-analyzer";

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === "true",
});

const isProd = process.env.NODE_ENV === "production";

const nextConfig: NextConfig = {
  // Link previews made on request (a page not built ahead, like a fleet
  // page) still need their font and default background.
  outputFileTracingIncludes: {
    "/**": ["./src/lib/og/fonts/**", "./public/images/og/default.jpg"],
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "niertransportation.com" }],
        destination: "https://www.niertransportation.com/:path*",
        permanent: true,
      },
      {
        source:
          "/blog/elevate-your-travel-experience-with-the-best-black-car-service-in-phoenix-az",
        destination: "/services/airport-transfers",
        permanent: true,
      },
      // ── Deleted posts Google still ranks (Semrush, Oct 2026) ──
      // Each now 404s ("Post not found"). Send them to the live page that
      // answers the same search so the rankings carry over.
      {
        // 19 keywords, best #12 ("phoenix bus charters")
        source:
          "/blog/the-best-charter-bus-rental-in-phoenix-your-complete-guide-to-group-transportation-in-the-valley-of-the-sun",
        destination: "/charter-bus-rental-phoenix",
        permanent: true,
      },
      {
        // 5 keywords ("javelina leap winery" #30)
        source:
          "/blog/sedona-wine-tasting-tour-at-javelina-leap-winery-winery-tour-barrel-tasting-and-wine-tasting-your-wine-tour-gateway-to-arizona-wineries-oct-25-2025",
        destination: "/routes/phoenix-to-sedona",
        permanent: true,
      },
      {
        // "john legend phoenix" #8; the concert has passed
        source:
          "/blog/john-legend-brings-soul-and-celebration-to-phoenix-on-november-15",
        destination: "/services/special-events",
        permanent: true,
      },
      {
        // Deleted post, still indexed (GSC, Oct 2026)
        source: "/blog/get-to-the-ncaa-women-s-final-four-in-style",
        destination: "/services/special-events",
        permanent: true,
      },
      {
        // Deleted post, still indexed (GSC, Oct 2026)
        source:
          "/blog/government-shutdown-and-airport-security-what-it-means-for-the-travel-industry-and-how-nier-transportation-keeps-you-moving",
        destination: "/blog/sky-harbor-airport-guide",
        permanent: true,
      },
      {
        // Deleted post, crawled but not indexed (GSC, Oct 2026)
        source:
          "/blog/phoenix-airport-transportation-premium-car-service-shuttle-and-limousine-service-for-az-corporate-transportation-scottsdale-trips-and-event-transportation",
        destination: "/airports/phx-sky-harbor",
        permanent: true,
      },
      // ── Legacy URL cleanup (GSC soft-404s + stale crawl paths) ──
      {
        source: "/services/charter-bus-rental-phoenix",
        destination: "/charter-bus-rental-phoenix",
        permanent: true,
      },
      {
        source: "/services/long-distance",
        destination: "/services/long-distance-drives",
        permanent: true,
      },
      {
        source: "/services/corporate-events",
        destination: "/services/corporate-and-event-logistics",
        permanent: true,
      },
      {
        source: "/services/recurring-rides",
        destination: "/services/reoccurring-rides",
        permanent: true,
      },
      {
        source: "/services/party-bus-weddings",
        destination: "/services/party-bus",
        permanent: true,
      },
      // Phoenix's location page was folded into the homepage (Oct 2026):
      // two pages were splitting the Phoenix searches.
      {
        source: "/locations/phoenix",
        destination: "/",
        permanent: true,
      },
      {
        source: "/california",
        destination: "/locations",
        permanent: true,
      },
      // ── Combo-matrix teardown (Aug 2026) ──────────────────────────────
      // The service×city and fleet×city pages are gone. Winners first:
      // airport/long-distance combos with a matching /routes page keep
      // the equity they earned. ORDER MATTERS — Next.js applies the first
      // matching rule, so these specific rules must stay ABOVE the two
      // catch-alls at the bottom.
      {
        source: "/services/airport-transfers/scottsdale",
        destination: "/routes/scottsdale-to-sky-harbor",
        permanent: true,
      },
      {
        source: "/services/airport-transfers/paradise-valley",
        destination: "/routes/paradise-valley-to-sky-harbor",
        permanent: true,
      },
      {
        source: "/services/airport-transfers/chandler",
        destination: "/routes/chandler-to-sky-harbor",
        permanent: true,
      },
      {
        source: "/services/airport-transfers/tempe",
        destination: "/routes/tempe-to-sky-harbor",
        permanent: true,
      },
      {
        source: "/services/airport-transfers/buckeye",
        destination: "/routes/buckeye-to-sky-harbor",
        permanent: true,
      },
      {
        source: "/services/long-distance-drives/tucson",
        destination: "/routes/tucson-to-phoenix",
        permanent: true,
      },
      {
        source: "/services/long-distance-drives/sedona",
        destination: "/routes/phoenix-to-sedona",
        permanent: true,
      },
      {
        source: "/services/long-distance-drives/flagstaff",
        destination: "/routes/flagstaff-to-phoenix",
        permanent: true,
      },
      {
        source: "/services/long-distance-drives/prescott",
        destination: "/routes/phoenix-to-prescott",
        permanent: true,
      },
      {
        source: "/services/airport-transfers/tucson",
        destination: "/routes/tucson-to-phoenix",
        permanent: true,
      },
      {
        source: "/services/point-to-point/tucson",
        destination: "/routes/tucson-to-phoenix",
        permanent: true,
      },
      // Everything else in the matrix collapses to its parent page.
      // (Two segments only — real one-segment pages are untouched.)
      {
        // Not the link-preview pictures (opengraph-image, twitter-image).
        source: "/services/:slug/:city((?!opengraph-image|twitter-image)[^/]+)",
        destination: "/services/:slug",
        permanent: true,
      },
      {
        // Not the link-preview pictures (opengraph-image, twitter-image).
        source: "/fleet/:slug/:city((?!opengraph-image|twitter-image)[^/]+)",
        destination: "/fleet/:slug",
        permanent: true,
      },
      {
        source: "/charter",
        destination: "/charter-bus-rental-phoenix",
        permanent: true,
      },
    ];
  },

  experimental: {
    optimizeCss: true,
  },

  images: {
    remotePatterns: [
      { protocol: "https", hostname: "cdn.sanity.io", pathname: "/images/**" },
      { protocol: "https", hostname: "res.cloudinary.com" },
    ],
  },

  compiler: {
    styledComponents: true,
  },

  ...(isProd ? {} : { turbopack: {} }),
};

export default withBundleAnalyzer(nextConfig);
