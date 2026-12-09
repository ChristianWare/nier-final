// src/app/airports/[slug]/page.tsx  (server component)
//
// SETUP: this template reuses the same class names as the route pages.
// Copy src/app/routes/[slug]/RoutePage.module.css to
// src/app/airports/[slug]/AirportPage.module.css — every class used
// below already exists in that file.

import { bookingLink } from "@/lib/booking/linkPrefill";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { airportsData } from "@/lib/airports";
import { routesData } from "@/lib/routes";
import Nav from "@/components/shared/Nav/Nav";
import Button from "@/components/shared/Button/Button";
import HowItWorks from "@/components/shared/HowItWorks/HowItWorks";
import AboutTestimonials from "@/components/AboutPage/AboutTestimonials/AboutTestimonials";
import AboutNumbers from "@/components/shared/AboutNumbers/AboutNumbers";
import Faq from "@/components/shared/Faq/Faq";
import LayoutWrapper from "@/components/shared/LayoutWrapper";
import SectionHeading from "@/components/shared/SectionHeading/SectionHeading";
import RelatedLinks from "@/components/shared/RelatedLinks/RelatedLinks";
import { locationPageCities } from "@/lib/cities";

// The cities each airport is closest to, linked from its page.
const AIRPORT_NEARBY_CITIES: Record<string, readonly string[]> = {
  "phx-sky-harbor": ["tempe", "scottsdale", "ahwatukee", "laveen", "chandler"],
  "mesa-gateway": [
    "queen-creek",
    "gilbert",
    "mesa",
    "san-tan-valley",
    "apache-junction",
  ],
  "scottsdale-airport": [
    "scottsdale",
    "carefree",
    "cave-creek",
    "paradise-valley",
    "fountain-hills",
  ],
};
import styles from "./AirportPage.module.css";
import Breadcrumbs from "@/components/shared/Breadcrumbs/Breadcrumbs";
import { SITE_URL } from "@/lib/site";
import Image from "next/image";
import { BUSINESS_REF } from "@/lib/schema";

type Params = { slug: string };

const OG_IMAGE = `${SITE_URL}/og-image.png`;

export function generateStaticParams() {
  return airportsData.map((a) => ({ slug: a.slug }));
}

/* ——— metadata ——— */
export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  const airport = airportsData.find((a) => a.slug === slug);
  if (!airport) return { title: "Airport Not Found" };

  const canonical = `${SITE_URL}/airports/${airport.slug}`;

  return {
    title: airport.metaTitle,
    description: airport.metaDescription,
    alternates: { canonical },
    openGraph: {
      title: airport.metaTitle,
      description: airport.metaDescription,
      url: canonical,
      type: "website",
      siteName: "Nier Transportation",
      images: [
        {
          url: OG_IMAGE,
          width: 1200,
          height: 630,
          alt: `Nier Transportation — ${airport.shortName} Airport Car Service`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: airport.metaTitle,
      description: airport.metaDescription,
      images: [OG_IMAGE],
    },
  };
}

/* ——— page component ——— */
export default async function AirportPage({
  params,
}: {
  params: Promise<Params>;
}) {
  const { slug } = await params;
  const airport = airportsData.find((a) => a.slug === slug);

  if (!airport) notFound();

  const canonical = `${SITE_URL}/airports/${airport.slug}`;

  /* Related links: routes that serve this airport first, then the
     other airports, then the hub. PHX also gets We-Ko-Pa — it's a
     Sky Harbor route in all but name. */
  const routesToThisAirport = routesData.filter(
    (r) => r.destination === airport.shortName,
  );
  const otherAirports = airportsData.filter((a) => a.slug !== airport.slug);

  const relatedLinks = [
    ...routesToThisAirport.map((r) => ({
      label: `${r.origin} to ${r.destination} car service`,
      href: `/routes/${r.slug}`,
    })),
    ...(airport.relatedPosts ?? []),
    ...(airport.slug === "phx-sky-harbor"
      ? [
          { label: "We-Ko-Pa Golf Club transfers", href: "/wekopa" },
          { label: "Denū Hotel & Spa airport transfers", href: "/denu-hotel" },
          {
            label: "Sedona Epic Stays airport transfers",
            href: "/sedona-epic-stays",
          },
        ]
      : []),
    ...(AIRPORT_NEARBY_CITIES[airport.slug] ?? [])
      .map((slug) => locationPageCities.find((c) => c.slug === slug))
      .filter((c): c is NonNullable<typeof c> => Boolean(c))
      .map((c) => ({
        label: `Car service in ${c.name}`,
        href: `/locations/${c.slug}`,
      })),
    ...otherAirports.map((a) => ({
      label: `${a.shortName} airport car service`,
      href: `/airports/${a.slug}`,
    })),
    { label: "View all airports →", href: "/airports" },
  ];

  const serviceSchema = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: `${airport.shortName} Airport Car Service`,
    description: airport.metaDescription,
    serviceType: "Airport Ground Transportation",
    url: canonical,
    areaServed: [
      {
        "@type": "Airport",
        name: airport.name,
        iataCode: airport.code,
      },
      { "@type": "City", name: "Phoenix" },
      { "@type": "City", name: "Scottsdale" },
    ],
    provider: BUSINESS_REF,
  };

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: airport.faqs.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <main>
      <script
        type='application/ld+json'
        dangerouslySetInnerHTML={{ __html: JSON.stringify(serviceSchema) }}
      />
      <script
        type='application/ld+json'
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }}
      />
      <Nav background='cream' />
      <Breadcrumbs
        items={[
          { name: "Airports", href: "/airports" },
          { name: airport.shortName },
        ]}
      />

      <section className={styles.intro}>
        <LayoutWrapper>
          <div className={styles.introContent}>
            <div className={styles.left}>
              <SectionHeading
                text={`${airport.code} · ${airport.shortName}`}
                color='cream'
              />
              <h1 className={`${styles.heading} h2`}>{airport.h1}</h1>
              <p className={styles.lead}>{airport.heroLine}</p>
              <div className={styles.ctas}>
                <Button
                  href={bookingLink("from-airport", airport.code)}
                  text={`Book a pickup at ${airport.code}`}
                  btnType='black'
                  arrow
                />
                <Button
                  href='/contact'
                  text='Get an instant quote'
                  btnType='underlinedBlack'
                  arrow
                />
              </div>
            </div>
            <div className={styles.right}>
              <div className={styles.imgContainer}>
                <Image
                  src={airport.heroImage}
                  alt={`${airport.name} airport`}
                  fill
                  className={styles.img}
                />
              </div>
            </div>
          </div>
        </LayoutWrapper>
      </section>

      {/* Airport details */}
      <section className={styles.overview}>
        <LayoutWrapper>
          <div className={styles.overviewGrid}>
            <div className={styles.overviewLeft}>
              <h2 className='h3'>Private Car Service at {airport.name}</h2>
              {airport.overview.map((paragraph, i) => (
                <p key={i} className={styles.desc}>
                  {paragraph}
                </p>
              ))}
              <div className={styles.specs}>
                <div className={styles.specItem}>
                  <span className={styles.specLabel}>Airport Code</span>
                  <span className={styles.specValue}>{airport.code}</span>
                </div>
                <div className={styles.specItem}>
                  <span className={styles.specLabel}>Terminals</span>
                  <span className={styles.specValue}>{airport.terminals}</span>
                </div>
                <div className={styles.specItem}>
                  <span className={styles.specLabel}>Drive Time</span>
                  <span className={styles.specValue}>{airport.driveTime}</span>
                </div>
              </div>
            </div>
            <div className={styles.overviewRight}>
              <div className={styles.amenities}>
                <h3 className='h5'>How pickup works</h3>
                <ul className={styles.amenitiesList}>
                  {airport.pickupHighlights.map((point, i) => (
                    <li key={i} className={styles.amenityItem}>
                      {point}
                    </li>
                  ))}
                </ul>
              </div>
              <div className={styles.bookCard}>
                <p className={styles.bookCardCopy}>{airport.bookCardCopy}</p>
                <Button
                  href={bookingLink("to-airport", airport.code)}
                  text={`Book a ride to ${airport.code}`}
                  btnType='white'
                  arrow
                />
              </div>
            </div>
          </div>
        </LayoutWrapper>
      </section>

      <HowItWorks />

      <Faq
        items={airport.faqs.map((f, i) => ({
          id: i,
          question: f.q,
          answer: f.a,
        }))}
      />

      <RelatedLinks
        title='Related routes, airports & guides'
        links={relatedLinks}
      />

      <AboutTestimonials />
      <AboutNumbers />
    </main>
  );
}
