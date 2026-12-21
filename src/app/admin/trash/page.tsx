import Link from "next/link";
import { db } from "@/lib/db";
import * as tz from "@/lib/timezone";
import { getCompanySettings } from "../../../../actions/admin/companySettings";
import { formatClock, formatMdy } from "@/lib/booking/statusBadge";
import { statusBadge } from "@/lib/booking/rideBadges";
import RideBadges from "@/components/admin/RideBadges/RideBadges";
import { TRASH_RETENTION_DAYS } from "@/lib/booking/trashRetention";
import {
  BulkActionBar,
  BulkSelectProvider,
  RowCheckbox,
  SelectAllCheckbox,
} from "../bookings/BulkSelect";
import styles from "./TrashPage.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PER_PAGE = 25;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Bookings in the Trash: restore them, or delete them for good. The
 *  nightly cleanup deletes unpaid ones after TRASH_RETENTION_DAYS. */
export default async function AdminTrashPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const { timezone } = await getCompanySettings();
  const now = Date.now();

  const where = { deletedAt: { not: null } };
  const total = await db.booking.count({ where });
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const raw = Number(sp.page);
  const page = Number.isFinite(raw)
    ? Math.min(Math.max(1, Math.floor(raw)), pages)
    : 1;

  const rows = await db.booking.findMany({
    where,
    orderBy: { deletedAt: "desc" },
    skip: (page - 1) * PER_PAGE,
    take: PER_PAGE,
    select: {
      id: true,
      status: true,
      pickupAt: true,
      deletedAt: true,
      deletedById: true,
      totalCents: true,
      guestName: true,
      guestEmail: true,
      user: { select: { name: true, email: true } },
      serviceType: { select: { name: true } },
      payment: { select: { id: true } },
    },
  });

  const deleterIds = [
    ...new Set(rows.map((r) => r.deletedById).filter(Boolean)),
  ] as string[];
  const deleters = deleterIds.length
    ? await db.user.findMany({
        where: { id: { in: deleterIds } },
        select: { id: true, name: true, email: true },
      })
    : [];
  const deleterName = new Map(
    deleters.map((u) => [u.id, u.name?.trim() || u.email]),
  );

  const pageHref = (n: number) =>
    n <= 1 ? "/admin/trash" : `/admin/trash?page=${n}`;

  return (
    <section className={styles.container}>
      <header className={styles.header}>
        <h1 className={`${styles.heading} h2`}>Trash</h1>
        <p className={styles.subcopy}>
          Deleted bookings stay here for {TRASH_RETENTION_DAYS} days, then
          they&apos;re deleted for good. Bookings with a payment on file are
          never deleted automatically. Select bookings to restore them or delete
          them now.
        </p>
      </header>

      {rows.length === 0 ? (
        <div className={styles.emptyCard}>
          <div className={styles.emptyTitle}>The Trash is empty</div>
          <div className='miniNote'>
            Bookings you delete show up here for {TRASH_RETENTION_DAYS} days.
          </div>
        </div>
      ) : (
        <BulkSelectProvider>
          <BulkActionBar inTrash />
          <div className={styles.tableCard}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.thCheck}>
                    <SelectAllCheckbox ids={rows.map((r) => r.id)} />
                  </th>
                  <th className={styles.th}>Pickup</th>
                  <th className={styles.th}>Client</th>
                  <th className={styles.th}>Service</th>
                  <th className={styles.th}>Deleted</th>
                  <th className={styles.th}>Deleted for good</th>
                  <th className={`${styles.th} ${styles.right}`}>Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((b) => {
                  const deletedAt = b.deletedAt as Date;
                  const daysLeft = Math.max(
                    0,
                    Math.ceil(
                      (deletedAt.getTime() +
                        TRASH_RETENTION_DAYS * DAY_MS -
                        now) /
                        DAY_MS,
                    ),
                  );
                  const client =
                    b.user?.name?.trim() ||
                    b.user?.email ||
                    b.guestName?.trim() ||
                    b.guestEmail ||
                    "Guest";
                  const by = b.deletedById
                    ? deleterName.get(b.deletedById)
                    : null;
                  return (
                    <tr key={b.id} className={styles.tr}>
                      <td className={styles.tdCheck}>
                        <RowCheckbox id={b.id} />
                      </td>
                      <td className={styles.td} data-label='Pickup'>
                        <Link
                          href={`/admin/bookings/${b.id}`}
                          className={styles.rowLink}
                        >
                          {formatMdy(b.pickupAt, timezone)}
                        </Link>
                        <div className='miniNote'>
                          {formatClock(b.pickupAt, timezone)}
                        </div>
                        <RideBadges
                          status={statusBadge(b.status)}
                          payment={null}
                        />
                      </td>
                      <td className={styles.td} data-label='Client'>
                        {client}
                      </td>
                      <td className={styles.td} data-label='Service'>
                        {b.serviceType?.name ?? "Ride"}
                      </td>
                      <td className={styles.td} data-label='Deleted'>
                        {tz.formatDateTime(deletedAt, timezone)}
                        {by ? <div className='miniNote'>by {by}</div> : null}
                      </td>
                      <td className={styles.td} data-label='Deleted for good'>
                        {b.payment ? (
                          <span className='badge badge_neutral'>
                            Kept: has a payment
                          </span>
                        ) : daysLeft === 0 ? (
                          <span className='badge badge_bad'>Tonight</span>
                        ) : (
                          <span
                            className={`badge ${daysLeft <= 3 ? "badge_warn" : "badge_neutral"}`}
                          >
                            In {daysLeft} day{daysLeft === 1 ? "" : "s"}
                          </span>
                        )}
                      </td>
                      <td
                        className={`${styles.td} ${styles.right}`}
                        data-label='Total'
                      >
                        {tz.formatMoney(b.totalCents ?? 0, "USD")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </BulkSelectProvider>
      )}

      {pages > 1 ? (
        <nav className={styles.pager} aria-label='Trash pages'>
          {page > 1 ? (
            <Link href={pageHref(page - 1)} className={styles.pageBtn}>
              Prev
            </Link>
          ) : (
            <span className={`${styles.pageBtn} ${styles.pageOff}`}>Prev</span>
          )}
          <span className='miniNote'>
            Page {page} of {pages} · {total} bookings
          </span>
          {page < pages ? (
            <Link href={pageHref(page + 1)} className={styles.pageBtn}>
              Next
            </Link>
          ) : (
            <span className={`${styles.pageBtn} ${styles.pageOff}`}>Next</span>
          )}
        </nav>
      ) : null}
    </section>
  );
}
