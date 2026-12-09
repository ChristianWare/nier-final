"use client";

import styles from "./SedonaPricing.module.css";
import LayoutWrapper from "@/components/shared/LayoutWrapper";
import SectionHeading from "@/components/shared/SectionHeading/SectionHeading";
import Button from "@/components/shared/Button/Button";

const COMMON = [
      "Luggage assistance included",
      "Real-time flight tracking",
      "Climate controlled cabin",
      "Flat rate each way, no surge pricing",
      "Door-to-door at your Sedona home",
    ];

// Barry's rates, Phoenix Sky Harbor ↔ Sedona, each way. The booking tool
// prices from Admin → Vehicle Categories; keep the two in step.
const plans = [
  {
    id: "sedona-suv",
    airport: "Sky Harbor ↔ Sedona",
    name: "Executive SUV",
    tagline: "Perfect for couples, families, and small groups.",
    price: 715,
    priceDetails: "Flat rate, each way",
    theme: "dark1",
    popular: true,
    features: ["Up to 7 passengers", ...COMMON],
  },
  {
    id: "sedona-sprinter",
    airport: "Sky Harbor ↔ Sedona",
    name: "13-Passenger Sprinter",
    tagline: "Ideal for larger families and groups traveling together.",
    price: 930,
    priceDetails: "Flat rate, each way",
    theme: "dark2",
    popular: true,
    features: ["Up to 13 passengers", ...COMMON],
  },
  {
    id: "sedona-minibus-22",
    airport: "Sky Harbor ↔ Sedona",
    name: "22-Passenger Mini-Bus",
    tagline: "Room for retreats, reunions, and wedding parties.",
    price: 985,
    priceDetails: "Flat rate, each way",
    theme: "light1",
    popular: true,
    features: ["Up to 22 passengers", ...COMMON],
  },
  {
    id: "sedona-minibus-28",
    airport: "Sky Harbor ↔ Sedona",
    name: "28-Passenger Mini-Bus",
    tagline: "The whole group in one vehicle.",
    price: 1045,
    priceDetails: "Flat rate, each way",
    theme: "light2",
    popular: true,
    features: ["Up to 28 passengers", ...COMMON],
  },
];

export default function SedonaPricing() {
  function scrollToBooking(e: React.MouseEvent) {
    e.preventDefault();
    const el = document.getElementById("booking");
    if (!el) return;
    const y = el.getBoundingClientRect().top + window.pageYOffset - 100;
    window.scrollTo({ top: y, behavior: "smooth" });
  }

  return (
    <section className={styles.container}>
      <LayoutWrapper>
        <div className={styles.top}>
          <SectionHeading text='Pricing' dot />
          <h2 className={styles.heading}>
            Simple, flat-rate pricing.
            <br />
            No surprises.
          </h2>
          <p className={styles.subCopy}>
            One fixed price per vehicle, each way, between Phoenix Sky Harbor
            and your Sedona home. No surge pricing and no meter running on the
            two-hour drive. Bigger groups get the right mix of vehicles,
            dispatched to arrive together.
          </p>
        </div>
        <div className={styles.cards}>
          {plans.map((plan) => (
            <div
              key={plan.id}
              className={`${styles.card} ${styles[plan.theme]}`}
            >
              {plan.popular && (
                <span className={styles.popularBadge}>{plan.airport}</span>
              )}
              <div className={styles.airportTag}>
                <SectionHeading
                  text={plan.airport}
                  dot
                  color={
                    plan.theme === "dark1" || plan.theme === "dark2"
                      ? "cream"
                      : "black"
                  }
                />
              </div>
              <div className={styles.cardTop}>
                <h3 className={styles.planName}>{plan.name}</h3>
                <p className={styles.planTagline}>{plan.tagline}</p>
                <div className={styles.priceRow}>
                  <span className={styles.priceDollar}>$</span>
                  <span className={styles.priceValue}>
                    {plan.price.toLocaleString("en-US")}
                  </span>
                  <span className={styles.priceUnit}>/ one way</span>
                </div>
                <hr className={styles.dividerLine} />
                <p className={`${styles.priceDetails} badge badge_neutral`}>
                  {plan.priceDetails}
                </p>
              </div>
              <div className={styles.cardCta}>
                <Button
                  href='#booking'
                  text='Book This Vehicle'
                  btnType={
                    plan.theme === "dark1" || plan.theme === "dark2"
                      ? "white"
                      : "black"
                  }
                  arrow
                  onClick={
                    scrollToBooking as React.MouseEventHandler<HTMLButtonElement>
                  }
                />
              </div>
              <div className={styles.divider} />
              <ul className={styles.featureList}>
                {plan.features.map((f) => (
                  <li key={f} className={styles.featureItem}>
                    <span className={styles.featureStar}>✦</span>
                    <span className={styles.featureText}>{f}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </LayoutWrapper>
    </section>
  );
}
