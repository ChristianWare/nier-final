"use client";

// A slim "Status key" above the bookings list and the dashboard tabs: every
// status badge in a row, and "What they mean" opens a short explanation of
// each, plus the payment tags. Closed by default so the bookings stay the
// focus; it remembers being opened in this browser.

import { useEffect, useState } from "react";
import type { BookingStatus } from "@prisma/client";
import { statusBadge, type PaymentTone } from "@/lib/booking/rideBadges";
import {
  paymentTagClass,
  statusBadgeClass,
} from "@/components/admin/RideBadges/RideBadges";
import styles from "./StatusKey.module.css";

const GROUPS: {
  title: string;
  items: { status: BookingStatus; meaning: string }[];
}[] = [
  {
    title: "Before it's booked",
    items: [
      {
        status: "DRAFT",
        meaning: "Saved partway through being created. Not a request yet.",
      },
      {
        status: "PENDING_REVIEW",
        meaning: "A new request. Approve or decline it.",
      },
      {
        status: "PENDING_PAYMENT",
        meaning: "Approved and waiting on the customer to pay.",
      },
      { status: "DECLINED", meaning: "The request was turned down." },
    ],
  },
  {
    title: "Booked",
    items: [
      {
        status: "CONFIRMED",
        meaning: "Booked and on the schedule, with no driver yet.",
      },
      {
        status: "ASSIGNED",
        meaning: "Booked, with a driver on it.",
      },
    ],
  },
  {
    title: "On the day",
    items: [
      {
        status: "EN_ROUTE",
        meaning: "The driver is on the way to the pickup.",
      },
      { status: "ARRIVED", meaning: "The driver is at the pickup." },
      { status: "IN_PROGRESS", meaning: "The passenger is on board." },
    ],
  },
  {
    title: "Finished",
    items: [
      {
        status: "COMPLETED",
        meaning: "Done. Driver pay is recorded, and corporate rides invoiced.",
      },
      { status: "NO_SHOW", meaning: "The passenger didn't show up." },
      { status: "CANCELLED", meaning: "Called off. It won't happen." },
      { status: "REFUNDED", meaning: "The payment was given back in full." },
      {
        status: "PARTIALLY_REFUNDED",
        meaning: "It happened, and part of the payment was given back.",
      },
    ],
  },
];

const PAYMENT: { tone: PaymentTone; label: string; meaning: string }[] = [
  {
    tone: "paid",
    label: "Paid",
    meaning: "Paid in full (the whole trip, for a ride in one).",
  },
  {
    tone: "partial",
    label: "Partly paid",
    meaning: "Some paid, like a deposit. A balance is left.",
  },
  { tone: "unpaid", label: "Unpaid", meaning: "Nothing paid yet." },
  {
    tone: "refunded",
    label: "Refunded",
    meaning: "All or part of the payment was given back.",
  },
];

const STORE = "nier-status-key-open";

export default function StatusKey() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORE) === "1") setOpen(true);
    } catch {
      // Storage can be off; the key just starts closed.
    }
  }, []);

  const toggle = () =>
    setOpen((was) => {
      try {
        window.localStorage.setItem(STORE, was ? "0" : "1");
      } catch {
        // ignore
      }
      return !was;
    });

  return (
    <section className={styles.key} aria-label='Status key'>
      <div className={styles.row}>
        <span className={styles.title}>Status key</span>
        <div className={styles.badges}>
          {GROUPS.flatMap((g) => g.items).map(({ status }) => {
            const b = statusBadge(status);
            return (
              <span key={status} className={statusBadgeClass(b.tone)}>
                {b.label}
              </span>
            );
          })}
        </div>
        <button
          type='button'
          className={styles.toggle}
          aria-expanded={open}
          onClick={toggle}
        >
          {open ? "Hide" : "What they mean"}
          <svg
            width='12'
            height='12'
            viewBox='0 0 24 24'
            fill='none'
            stroke='currentColor'
            strokeWidth='2.5'
            strokeLinecap='round'
            strokeLinejoin='round'
            className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`}
            aria-hidden='true'
          >
            <polyline points='6 9 12 15 18 9' />
          </svg>
        </button>
      </div>

      {open ? (
        <div className={styles.details}>
          {GROUPS.map((g) => (
            <div key={g.title} className={styles.group}>
              <div className={styles.groupTitle}>{g.title}</div>
              <dl className={styles.list}>
                {g.items.map(({ status, meaning }) => {
                  const b = statusBadge(status);
                  return (
                    <div key={status} className={styles.item}>
                      <dt>
                        <span className={statusBadgeClass(b.tone)}>
                          {b.label}
                        </span>
                      </dt>
                      <dd>{meaning}</dd>
                    </div>
                  );
                })}
              </dl>
            </div>
          ))}
          <div className={styles.group}>
            <div className={styles.groupTitle}>Payment tags</div>
            <dl className={styles.list}>
              {PAYMENT.map((p) => (
                <div key={p.tone} className={styles.item}>
                  <dt>
                    <span className={paymentTagClass(p.tone)}>{p.label}</span>
                  </dt>
                  <dd>{p.meaning}</dd>
                </div>
              ))}
            </dl>
            <p className={styles.note}>
              A ride has a status and a payment tag. The status is where the
              ride is; the tag is its money. So a ride can be Paid and still
              Confirmed, or Driver assigned and Unpaid.
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
