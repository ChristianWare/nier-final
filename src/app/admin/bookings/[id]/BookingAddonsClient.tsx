"use client";

// Booking page: the ride's add-ons (Meet & Greet…), each with Waive or
// Charge again while the ride is unpaid.

import { useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import { addonLineLabel } from "@/lib/booking/addons";
import { setBookingAddonWaived } from "../../../../../actions/admin/bookingAddons";
import styles from "./BookingAddons.module.css";

type Addon = {
  id: string;
  type: string;
  label: string | null;
  quantity: number;
  unitPriceCents: number;
  totalPriceCents: number;
  waived: boolean;
  toDriver: boolean;
};

const usd = (c: number) => `$${(c / 100).toFixed(2)}`;

export default function BookingAddonsClient({
  addons,
  canChange,
}: {
  addons: Addon[];
  /** Unpaid and not over yet. */
  canChange: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function toggle(a: Addon) {
    setBusy(a.id);
    try {
      const res = await setBookingAddonWaived(a.id, !a.waived);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(
        a.waived
          ? `${addonLineLabel(a)} charged again`
          : `${addonLineLabel(a)} waived`,
      );
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className={styles.list}>
      {addons.map((a) => (
        <div key={a.id} className={styles.row}>
          <div className={styles.name}>
            <span>{addonLineLabel(a)}</span>
            {a.toDriver ? (
              <span className={styles.note}>Goes to the driver in full</span>
            ) : null}
          </div>
          <span className={styles.amount}>
            {a.waived ? (
              <>
                <s>{usd(a.unitPriceCents * a.quantity)}</s> Waived
              </>
            ) : (
              usd(a.totalPriceCents)
            )}
          </span>
          {canChange ? (
            <button
              type='button'
              className={styles.btn}
              disabled={busy === a.id}
              onClick={() => toggle(a)}
            >
              {busy === a.id ? "Saving…" : a.waived ? "Charge again" : "Waive"}
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}
