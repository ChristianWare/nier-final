import { Suspense } from "react";
import type { Metadata } from "next";
import Nav from "@/components/shared/Nav/Nav";
import Faq from "@/components/shared/Faq/Faq";
import { sedonaQuestions } from "@/lib/data";
import SedonaBookingSection from "@/components/Sedona/SedonaBookingSection/SedonaBookingSection";
import SedonaPricing from "@/components/Sedona/SedonaPricing/SedonaPricing";
import SedonaFinalCTA from "@/components/Sedona/SedonaFinalCTA/SedonaFinalCTA";
import ServicePageIntro from "@/components/ServicesPage/ServicePageIntro/ServicePageIntro";
import SedonaImage from "../../../public/images/areas/sedona.jpg";
import Img2 from "../../../public/images/people/linda.jpg";
import Marquee from "@/components/shared/Marquee/Marquee";
import ScrollToSectionButton from "@/components/shared/ScrollToSectionButton/ScrollToSectionButton";
import ClearHash from "@/components/shared/ClearHash/ClearHash";
import FlightTrackerSection from "@/components/HomePage/FlightTrackerSection/FlightTrackerSection";
import { SITE_URL } from "@/lib/site";
import { BUSINESS_REF } from "@/lib/schema";

export const metadata: Metadata = {
  title:
    "Sedona Epic Stays Airport Transfers | Sky Harbor to Sedona | Nier Transportation",
  description:
    "Flat-rate private transfers between Phoenix Sky Harbor Airport and your Sedona Epic Stays home. Executive SUVs from $715 each way, plus 13-passenger Sprinters and 22- and 28-passenger mini-buses for groups.",
  alternates: {
    canonical: `${SITE_URL}/sedona-epic-stays`,
  },
  openGraph: {
    title: "Sedona Epic Stays Airport Transfers | Nier Transportation",
    description:
      "Flat-rate Sky Harbor ↔ Sedona transfers in SUVs, Sprinters and mini-buses. Flight tracked, one price each way.",
    url: `${SITE_URL}/sedona-epic-stays`,
  },
};

const sedonaServiceSchema = {
  "@context": "https://schema.org",
  "@type": "Service",
  name: "Sedona Epic Stays Airport Transfers",
  url: `${SITE_URL}/sedona-epic-stays`,
  description:
    "Private flat-rate transfers between Phoenix Sky Harbor International Airport and Sedona Epic Stays vacation homes in Sedona and the Village of Oak Creek, in Executive SUVs, 13-passenger Sprinters and 22- and 28-passenger mini-buses.",
  provider: BUSINESS_REF,
  areaServed: ["Sedona", "Village of Oak Creek", "Phoenix"],
};

export default function SedonaEpicStaysPage() {
  return (
    <main>
      <script
        type='application/ld+json'
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(sedonaServiceSchema),
        }}
      />
      <ClearHash />
      <Nav background='cream' />

      {/* ─── HERO ─── */}
      <ServicePageIntro
        heading='Sedona Epic Stays ↔ Sky Harbor'
        label='Airport transfers'
        description={
          <>
            Sedona Epic Stays rents Sedona vacation homes that sleep 10 to 28
            guests, with red rock views, heated pools and hot tubs, and its
            guest concierge introduces you to trusted local partners. We&apos;re
            the one for private transfers between Phoenix Sky Harbor and your
            home, in SUVs, Sprinters and mini-buses.
          </>
        }
        website={{ name: "Sedona Epic Stays", href: "https://sedonaepicstays.com/" }}
        stat={{
          quote:
            "Have used this service multiple times. The drivers are great. Always very professional and prompt. You can tell they care about safety and a great customer experience, would definitely recommend it.",
          authorImage: Img2,
          authorName: "Illeana L.",
        }}
        heroImage={SedonaImage}
        button={
          <ScrollToSectionButton
            sectionId='booking'
            text='Book Your Transfer'
          />
        }
      />
      <Marquee words={["Sedona Epic Stays"]} speedSeconds={90} />

      <SedonaPricing />
      <FlightTrackerSection />

      {/* ─── INLINE BOOKING ─── */}
      <section id='booking'>
        <Suspense
          fallback={
            <div
              style={{
                padding: "6rem 3rem",
                textAlign: "center",
                fontSize: "1.6rem",
                opacity: 0.4,
              }}
            >
              Loading...
            </div>
          }
        >
          <SedonaBookingSection />
        </Suspense>
      </section>

      <Faq items={sedonaQuestions} />

      <SedonaFinalCTA />
    </main>
  );
}
