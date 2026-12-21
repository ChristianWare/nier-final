"use client";

// A slim "Status key" bar above the bookings list and the dashboard tabs.
// Show opens a table: each status, one per row, with what it means, then the
// payment tags. Closed by default so the bookings stay the focus; it
// remembers being opened in this browser.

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
      <button
        type='button'
        className={styles.head}
        aria-expanded={open}
        onClick={toggle}
      >
        <span className={styles.title}>Status key</span>
        <span className={styles.hint}>What each badge means</span>
        <span className={styles.toggle}>
          {open ? "Hide" : "Show"}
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
        </span>
      </button>

      {open ? (
        <div className={styles.body}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope='col' className={styles.colBadge}>
                  Status
                </th>
                <th scope='col'>What it means</th>
              </tr>
            </thead>
            {GROUPS.map((g) => (
              <tbody key={g.title}>
                <tr className={styles.groupRow}>
                  <th scope='colgroup' colSpan={2}>
                    {g.title}
                  </th>
                </tr>
                {g.items.map(({ status, meaning }) => {
                  const b = statusBadge(status);
                  return (
                    <tr key={status}>
                      <td className={styles.colBadge}>
                        <span className={statusBadgeClass(b.tone)}>
                          {b.label}
                        </span>
                      </td>
                      <td>{meaning}</td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
            <tbody>
              <tr className={styles.groupRow}>
                <th scope='colgroup' colSpan={2}>
                  Payment tags
                </th>
              </tr>
              {PAYMENT.map((p) => (
                <tr key={p.tone}>
                  <td className={styles.colBadge}>
                    <span className={paymentTagClass(p.tone)}>{p.label}</span>
                  </td>
                  <td>{p.meaning}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className={styles.note}>
            Every ride has a status and a payment tag. The status is where the
            ride is; the tag is its money. So a ride can be Paid and still
            Confirmed, or Driver assigned and Unpaid. Hover over (or tap) any
            badge on the site to see what it means.
          </p>
        </div>
      ) : null}
    </section>
  );
}
