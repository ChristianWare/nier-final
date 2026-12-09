import { MetadataRoute } from "next";
import { servicesData } from "@/lib/services";
import { locationPageCities } from "@/lib/cities";
import { routesData } from "@/lib/routes";
import { airportsData } from "@/lib/airports";
import { airportGuides, CHECKED_ON } from "@/lib/airportGuides";
import { fleetData } from "@/lib/data";
import { getAllPosts } from "@/lib/blog";

const baseUrl = "https://www.niertransportation.com";

// Honest lastmod. Google ignores <lastmod> when every URL claims "now" on
// every request (which is what `new Date()` did). Bump a date here whenever
// a page actually changes; everything else falls back to the last broad
// site update. Blog posts carry their own dates from frontmatter.
const DEFAULT_LAST_MOD = "2026-07-29";

// Every location page gained the stats, top-services, neighborhoods, and
// testimonials sections plus per-city hero images in the Sept 12 deploy.
const LOCATIONS_LAST_MOD = "2026-09-12";

const LAST_MOD: Partial<Record<string, string>> = {
  "/charter-bus-rental-phoenix": "2026-11-05",
  "/charter-bus-rental-scottsdale": "2026-11-05",
  "/services/airport-transfers": "2026-08-12",
  "/services/group-transportation": "2026-11-05",
  "/routes/tempe-to-sky-harbor": "2026-08-11",
  "/routes/buckeye-to-sky-harbor": "2026-08-11",
  "/airports": "2026-09-12",
  "/airports/private-aviation": "2026-09-12",
  "/airports/deer-valley": "2026-09-12",
  "/airports/tucson-international": "2026-09-12",
  "/denu-hotel": "2026-09-12",
  // Oct 11 2026: terminal guides linked, shuttle wording, city FAQs.
  "/airports/phx-sky-harbor": "2026-10-11",
  "/routes/tucson-to-phoenix": "2026-10-11",
  "/routes/phoenix-to-sedona": "2026-10-11",
  "/routes/flagstaff-to-phoenix": "2026-10-11",
  "/routes/phoenix-to-grand-canyon": "2026-10-11",
  "/partners": "2026-12-09",
  "/sedona-epic-stays": "2026-12-09",
  ...Object.fromEntries(
    [
      "paradise-valley",
      "tempe",
      "chandler",
      "mesa",
      "gilbert",
      "glendale",
      "peoria",
      "cave-creek",
      "fountain-hills",
      "sedona",
      "tucson",
    ].map((c) => [`/locations/${c}`, "2026-10-11"]),
  ),
};

function lastMod(path: string, fallback: string = DEFAULT_LAST_MOD): Date {
  return new Date(LAST_MOD[path] ?? fallback);
}

export default function sitemap(): MetadataRoute.Sitemap {
  // All published blog posts from /content/blog (drafts are already
  // excluded by getAllPosts in production builds)
  const posts = getAllPosts();

  // Static pages
  // Note: /corporate is the login-gated portal (middleware redirects it),
  // so it never belongs here. /corporate-accounts is the public page.
  const staticPages = [
    "",
    "/about",
    "/services",
    "/fleet",
    "/routes",
    "/airports",
    "/airports/private-aviation",
    "/locations",
    "/wekopa",
    "/denu-hotel",
    "/sedona-epic-stays",
    "/partners",
    "/charter-bus-rental-phoenix",
    "/charter-bus-rental-scottsdale",
    "/corporate-accounts",
    "/book",
    "/blog",
    "/contact",
    "/terms",
    "/privacy",
  ].map((route) => ({
    url: `${baseUrl}${route}`,
    lastModified: lastMod(route),
    changeFrequency: "monthly" as const,
    priority: route === "" ? 1 : 0.8,
  }));

  const blogPages = posts.map((post) => ({
    url: `${baseUrl}/blog/${post.slug.current}`,
    lastModified: new Date(post.updatedAt),
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  const servicePages = servicesData.map((service) => ({
    url: `${baseUrl}/services/${service.slug}`,
    lastModified: lastMod(`/services/${service.slug}`),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  // Phoenix is excluded: its page is the homepage (/locations/phoenix 301s).
  const locationPages = locationPageCities.map((city) => ({
    url: `${baseUrl}/locations/${city.slug}`,
    lastModified: lastMod(`/locations/${city.slug}`, LOCATIONS_LAST_MOD),
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  const routePages = routesData.map((route) => ({
    url: `${baseUrl}/routes/${route.slug}`,
    lastModified: lastMod(`/routes/${route.slug}`),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  const airportPages = airportsData.map((airport) => ({
    url: `${baseUrl}/airports/${airport.slug}`,
    lastModified: lastMod(`/airports/${airport.slug}`),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  // Sky Harbor terminal guides; lastmod = the date the facts were checked.
  const airportGuidePages = airportGuides.map((g) => ({
    url: `${baseUrl}/airports/${g.airportSlug}/${g.slug}`,
    lastModified: new Date(CHECKED_ON),
    changeFrequency: "monthly" as const,
    priority: 0.7,
  }));

  // Vehicle pages
  const fleetPages = fleetData.map((vehicle) => ({
    url: `${baseUrl}/fleet/${vehicle.slug}`,
    lastModified: lastMod(`/fleet/${vehicle.slug}`),
    changeFrequency: "monthly" as const,
    priority: 0.6,
  }));

  // Service + city combo pages are gone (301'd to parents) and must never
  // be re-added here.

  return [
    ...staticPages,
    ...blogPages,
    ...servicePages,
    ...locationPages,
    ...routePages,
    ...airportPages,
    ...airportGuidePages,
    ...fleetPages,
  ];
}
