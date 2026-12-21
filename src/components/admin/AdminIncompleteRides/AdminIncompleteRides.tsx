"use client";

import styles from "./AdminIncompleteRides.module.css";
import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import Modal from "@/components/shared/Modal/Modal";
import BulkConfirmModal from "@/components/admin/BulkConfirmModal/BulkConfirmModal";
import FilterSelect from "@/components/shared/FilterSelect/FilterSelect";
import ListPager, { usePaged } from "@/components/admin/ListPager/ListPager";
import { PaymentTag } from "@/components/admin/RideBadges/RideBadges";
import type { PaymentTagInfo } from "@/lib/booking/rideBadges";
import { updateBookingStatus } from "../../../../actions/admin/bookings";
import { markRidesComplete } from "../../../../actions/admin/bulkCompleteRides";

export type IncompleteRideItem = {
  id: string;
  status: string;
  pickupAtIso: string;
  durationMinutes: number | null;
  pickupAddress: string;
  dropoffAddress: string;
  serviceName: string;
  vehicleName: string | null;
  driverName: string | null;
  totalCents: number;
  currency: string;
  /** Paid / Partly paid / Unpaid, or null when there's nothing to say. */
  payment: PaymentTagInfo | null;
  customer: {
    name: string;
    email: string | null;
  };
};

type PayFilter = "all" | "paid" | "unpaid";

const isPaid = (r: IncompleteRideItem) => r.payment?.tone === "paid";

type Props = {
  items: IncompleteRideItem[];
  timeZone: string;
  bookingHrefBase?: string;
};

function formatPickupAt(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function overdueLabel(pickupAtIso: string, durationMinutes: number | null) {
  const pickupAt = new Date(pickupAtIso);
  const duration = durationMinutes ?? 60;
  const expectedEnd = new Date(pickupAt.getTime() + duration * 60 * 1000);
  const overdueMs = Date.now() - expectedEnd.getTime();
  const overdueHours = overdueMs / (1000 * 60 * 60);

  if (overdueHours < 1) {
    const mins = Math.round(overdueMs / (1000 * 60));
    return `${mins}m overdue`;
  }
  if (overdueHours < 24) {
    return `${Math.round(overdueHours)}h overdue`;
  }
  const days = Math.round(overdueHours / 24);
  return `${days}d overdue`;
}

function prettyStatus(s: string) {
  const parts = String(s).split("_").filter(Boolean);
  if (!parts.length) return String(s);
  return parts
    .map((p) => p.slice(0, 1).toUpperCase() + p.slice(1).toLowerCase())
    .join(" ");
}

function statusTone(s: string): "neutral" | "warning" | "danger" {
  if (s === "IN_PROGRESS") return "warning";
  if (s === "EN_ROUTE" || s === "ARRIVED") return "warning";
  return "neutral";
}

function shortAddress(address: string) {
  if (!address) return "";
  return address.split(",")[0]?.trim() || address;
}

export default function AdminIncompleteRides({
  items,
  timeZone,
  bookingHrefBase = "/admin/bookings",
}: Props) {
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const router = useRouter();
  const [payFilter, setPayFilter] = useState<PayFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkPending, setBulkPending] = useState(false);

  const visible = useMemo(
    () => items.filter((item) => !dismissed.has(item.id)),
    [items, dismissed],
  );
  const paidCount = visible.filter(isPaid).length;
  const shown = visible.filter((r) =>
    payFilter === "paid"
      ? isPaid(r)
      : payFilter === "unpaid"
        ? !isPaid(r)
        : true,
  );
  // 25 a page; a new filter starts at page 1. Picks are kept across pages.
  const paged = usePaged(shown, payFilter, 25);
  const pageAllOn =
    paged.rows.length > 0 && paged.rows.every((r) => selected.has(r.id));
  const picked = visible.filter((r) => selected.has(r.id));
  const n = picked.length;
  const pickedUnpaid = picked.filter((r) => !isPaid(r)).length;
  const rideWord = (k: number) => (k === 1 ? "ride" : "rides");

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const togglePage = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const r of paged.rows) {
        if (pageAllOn) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });

  async function runBulk() {
    if (bulkPending || n === 0) return;
    setBulkPending(true);
    try {
      const res = await markRidesComplete(picked.map((r) => r.id));
      if (res.done.length > 0) {
        toast.success(
          `Marked ${res.done.length} ${rideWord(res.done.length)} complete`,
        );
      }
      for (const e of res.errors) toast.error(e);
      setDismissed((prev) => new Set([...prev, ...res.done]));
      setSelected(new Set());
      setBulkOpen(false);
      startTransition(() => router.refresh());
    } finally {
      setBulkPending(false);
    }
  }

  const confirmingItem = confirmId
    ? (visible.find((i) => i.id === confirmId) ?? null)
    : null;

  function handleMarkComplete(id: string) {
    setConfirmId(id);
  }

  function handleConfirm() {
    if (!confirmId) return;
    const id = confirmId;
    // Optimistic: remove from list immediately
    setDismissed((prev) => new Set([...prev, id]));
    setSelected((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setConfirmId(null);

    startTransition(async () => {
      const fd = new FormData();
      fd.append("bookingId", id);
      fd.append("status", "COMPLETED");
      await updateBookingStatus(fd);
    });
  }

  if (visible.length === 0) return null;

  return (
    <>
      <section
        className={styles.container}
        aria-label='Incomplete rides needing attention'
      >
        <header className={styles.header}>
          <div className={styles.titleRow}>
            <h2 className={`cardTitle h4 ${styles.urgentHeading}`}>
              Incomplete rides — not marked complete ({visible.length})
            </h2>

            <p className={styles.earningsNote}>
              <strong>
                Driver earnings are only recorded once a ride is marked
                complete.
              </strong>{" "}
              These rides are past their expected end time but are still in an
              active status. Mark each one complete as soon as the trip has
              finished so earnings are correctly recorded in payroll reports.
            </p>
          </div>
          <div className={styles.controls}>
            <FilterSelect
              label='Payment'
              value={payFilter}
              onChange={setPayFilter}
              options={[
                { value: "all", label: "All", count: visible.length },
                { value: "paid", label: "Paid", count: paidCount },
                {
                  value: "unpaid",
                  label: "Not paid",
                  count: visible.length - paidCount,
                },
              ]}
            />
            <span className='miniNote'>
              Tick rides to mark several complete at once.
            </span>
          </div>
        </header>

        {n > 0 ? (
          <div className={styles.bar}>
            <span className={styles.barCount}>
              {n} {rideWord(n)} selected
            </span>
            <button
              type='button'
              className={`${styles.barBtn} ${styles.barGood}`}
              disabled={bulkPending}
              onClick={() => setBulkOpen(true)}
            >
              Mark complete
            </button>
            <button
              type='button'
              className={styles.barGhost}
              disabled={bulkPending}
              onClick={() => setSelected(new Set())}
            >
              Clear
            </button>
          </div>
        ) : null}

        <div className={styles.tableCard}>
          <table className={styles.table}>
            <thead className={styles.thead}>
              <tr className={styles.trHead}>
                <th className={`${styles.th} ${styles.thCheck}`}>
                  <input
                    type='checkbox'
                    checked={pageAllOn}
                    onChange={togglePage}
                    aria-label='Select every ride on this page'
                  />
                </th>
                <th className={styles.th}>Status</th>
                <th className={styles.th}>Pickup</th>
                <th className={styles.th}>Overdue</th>
                <th className={styles.th}>Client</th>
                <th className={styles.th}>Driver</th>
                <th className={styles.th}>Service</th>
                <th className={`${styles.th} ${styles.thRight}`}></th>
              </tr>
            </thead>

            <tbody>
              {paged.rows.map((b) => {
                const pickupLabel = formatPickupAt(b.pickupAtIso, timeZone);
                const overdue = overdueLabel(b.pickupAtIso, b.durationMinutes);
                const tone = statusTone(b.status);
                const href = `${bookingHrefBase}/${encodeURIComponent(b.id)}`;
                const route = `${shortAddress(b.pickupAddress)} → ${shortAddress(b.dropoffAddress)}`;

                return (
                  <tr
                    key={b.id}
                    className={`${styles.tr} ${selected.has(b.id) ? styles.trPicked : ""}`}
                  >
                    <td
                      className={`${styles.td} ${styles.tdCheck}`}
                      data-label='Select'
                    >
                      <input
                        type='checkbox'
                        checked={selected.has(b.id)}
                        onChange={() => toggle(b.id)}
                        aria-label={`Select ${b.customer.name}, ${pickupLabel}`}
                      />
                    </td>
                    <td className={styles.td} data-label='Status'>
                      <Link
                        href={href}
                        className={styles.rowStretchedLink}
                        aria-hidden='true'
                        tabIndex={-1}
                      />
                      <div
                        className={`${styles.cellInner} ${styles.statusStack}`}
                      >
                        <span
                          className={`${styles.badge} ${styles[`badge_${tone}`]}`}
                        >
                          {prettyStatus(b.status)}
                        </span>
                        {b.payment ? <PaymentTag payment={b.payment} /> : null}
                      </div>
                    </td>

                    <td className={styles.td} data-label='Pickup'>
                      <Link
                        href={href}
                        className={styles.rowStretchedLink}
                        aria-hidden='true'
                        tabIndex={-1}
                      />
                      <div
                        className={`${styles.cellStack} ${styles.cellInner}`}
                      >
                        <Link href={href} className={styles.rowLink}>
                          {pickupLabel}
                        </Link>
                        <div className={styles.cellSub}>{route}</div>
                      </div>
                    </td>

                    <td className={styles.td} data-label='Overdue'>
                      <Link
                        href={href}
                        className={styles.rowStretchedLink}
                        aria-hidden='true'
                        tabIndex={-1}
                      />
                      <div className={styles.cellInner}>
                        <span className={styles.overduePill}>{overdue}</span>
                      </div>
                    </td>

                    <td className={styles.td} data-label='Client'>
                      <Link
                        href={href}
                        className={styles.rowStretchedLink}
                        aria-hidden='true'
                        tabIndex={-1}
                      />
                      <div
                        className={`${styles.cellStack} ${styles.cellInner}`}
                      >
                        <span className={styles.rowLink}>
                          {b.customer.name}
                        </span>
                        {b.customer.email && (
                          <span className={styles.cellSub}>
                            {b.customer.email}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className={styles.td} data-label='Driver'>
                      <Link
                        href={href}
                        className={styles.rowStretchedLink}
                        aria-hidden='true'
                        tabIndex={-1}
                      />
                      <div className={styles.cellInner}>
                        <span className={styles.rowLink}>
                          {b.driverName ?? (
                            <span className={styles.unassigned}>
                              Unassigned
                            </span>
                          )}
                        </span>
                      </div>
                    </td>

                    <td className={styles.td} data-label='Service'>
                      <Link
                        href={href}
                        className={styles.rowStretchedLink}
                        aria-hidden='true'
                        tabIndex={-1}
                      />
                      <div className={styles.cellInner}>
                        <span className={styles.rowLink}>{b.serviceName}</span>
                        {b.vehicleName && (
                          <div className={styles.cellSub}>{b.vehicleName}</div>
                        )}
                      </div>
                    </td>

                    <td
                      className={`${styles.td} ${styles.tdRight}`}
                      data-label='Action'
                    >
                      <div className={styles.actionGroup}>
                        <Link href={href} className='primaryBtn'>
                          Review
                        </Link>
                        <button
                          type='button'
                          className='dangerBtn'
                          onClick={() => handleMarkComplete(b.id)}
                          disabled={isPending}
                        >
                          Mark complete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {shown.length === 0 ? (
          <p className='emptySmall'>No rides match this filter.</p>
        ) : null}
        <ListPager
          page={paged.page}
          pages={paged.pages}
          total={paged.total}
          noun='rides'
          onPage={paged.setPage}
          label='Incomplete ride pages'
        />
      </section>

      <BulkConfirmModal
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        onConfirm={runBulk}
        pending={bulkPending}
        title={`Mark ${n} ${rideWord(n)} complete?`}
        body={
          <>
            Each ride is recorded in driver earnings and payroll, and corporate
            rides get their invoice, the same as marking them one by one.
            {pickedUnpaid > 0 ? (
              <>
                {" "}
                <strong>
                  {pickedUnpaid} of them{" "}
                  {pickedUnpaid === 1 ? "isn't" : "aren't"} marked paid.
                </strong>
              </>
            ) : null}
          </>
        }
        confirmLabel='Mark complete'
        pendingLabel='Marking complete...'
      />

      <Modal isOpen={confirmId !== null} onClose={() => setConfirmId(null)}>
        <div className={styles.modalContent}>
          <h3 className={` cardTitle h4`}>Mark this ride as complete?</h3>

          {confirmingItem && (
            <div className={styles.modalDetails}>
              <div className={styles.modalDetailRow}>
                <span className={styles.modalDetailLabel}>Client</span>
                <span className={styles.modalDetailValue}>
                  {confirmingItem.customer.name}
                </span>
              </div>
              <div className={styles.modalDetailRow}>
                <span className={styles.modalDetailLabel}>Pickup</span>
                <span className={styles.modalDetailValue}>
                  {formatPickupAt(confirmingItem.pickupAtIso, timeZone)}
                </span>
              </div>
              <div className={styles.modalDetailRow}>
                <span className={styles.modalDetailLabel}>Route</span>
                <span className={styles.modalDetailValue}>
                  {shortAddress(confirmingItem.pickupAddress)} →{" "}
                  {shortAddress(confirmingItem.dropoffAddress)}
                </span>
              </div>
              {confirmingItem.driverName && (
                <div className={styles.modalDetailRow}>
                  <span className={styles.modalDetailLabel}>Driver</span>
                  <span className={styles.modalDetailValue}>
                    {confirmingItem.driverName}
                  </span>
                </div>
              )}
              <div className={styles.modalDetailRow}>
                <span className={styles.modalDetailLabel}>Overdue by</span>
                <span
                  className={`${styles.modalDetailValue} ${styles.overdueValue}`}
                >
                  {overdueLabel(
                    confirmingItem.pickupAtIso,
                    confirmingItem.durationMinutes,
                  )}
                </span>
              </div>
            </div>
          )}

          <p className={styles.modalNote}>
            Marking this complete will record the ride in driver earnings and
            payroll. If a corporate account is linked, an invoice will be
            generated automatically.
          </p>

          <div className={styles.modalActions}>
            <button
              type='button'
              className='primaryBtn'
              onClick={() => setConfirmId(null)}
            >
              Cancel
            </button>
            <button
              type='button'
              className='goodBtn'
              onClick={handleConfirm}
              disabled={isPending}
            >
              Yes, mark complete
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
