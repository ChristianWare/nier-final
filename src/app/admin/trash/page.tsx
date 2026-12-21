import Link from "next/link";
import { db } from "@/lib/db";
import * as tz from "@/lib/timezone";
import { getCompanySettings } from "../../../../actions/admin/companySettings";
import { formatClock, formatMdy } from "@/lib/booking/statusBadge";
import { statusBadge } from "@/lib/booking/rideBadges";
import { TRASH_RETENTION_DAYS } from "@/lib/booking/trashRetention";
import { TRASH_KINDS, isTrashKind, type TrashKind } from "@/lib/trash/kinds";
import TrashList, { type TrashRow } from "./TrashList";
import TrashTypeFilter from "./TrashTypeFilter";
import TrashSearch from "./TrashSearch";
import styles from "./TrashPage.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PER_PAGE = 25;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Everything deleted in the last 30 days: bookings (Booking.deletedAt) and
 *  everything else (TrashItem). Filter by type, restore, or delete now. */
export default async function AdminTrashPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const sp = await searchParams;
  const type: TrashKind | "all" =
    sp.type && isTrashKind(sp.type) ? sp.type : "all";
  const q = (sp.q ?? "").trim().slice(0, 100);

  // Search: bookings by customer, email, phone, address, booking number;
  // everything else by its name and details (email, code, company...).
  const has = { contains: q, mode: "insensitive" as const };
  const bookingWhere = {
    deletedAt: { not: null },
    ...(q
      ? {
          OR: [
            { guestName: has },
            { guestEmail: has },
            { guestPhone: has },
            { pickupAddress: has },
            { dropoffAddress: has },
            { id: { startsWith: q.toLowerCase() } },
            { user: { name: has } },
            { user: { email: has } },
          ],
        }
      : {}),
  };
  const itemSearch = q ? { OR: [{ label: has }, { detail: has }] } : {};
  const { timezone } = await getCompanySettings();
  const now = Date.now();

  // Counts for the filter.
  const [bookingCount, itemGroups] = await Promise.all([
    db.booking.count({ where: bookingWhere }),
    db.trashItem.groupBy({
      by: ["kind"],
      where: itemSearch,
      _count: { _all: true },
    }),
  ]);
  const counts: Record<string, number> = { booking: bookingCount };
  for (const g of itemGroups) counts[g.kind] = g._count._all;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);
  const shownTotal = type === "all" ? total : (counts[type] ?? 0);

  const pages = Math.max(1, Math.ceil(shownTotal / PER_PAGE));
  const raw = Number(sp.page);
  const page = Number.isFinite(raw)
    ? Math.min(Math.max(1, Math.floor(raw)), pages)
    : 1;
  // Newest first across both lists: take enough of each, merge, slice.
  const upTo = page * PER_PAGE;

  const [bookings, items] = await Promise.all([
    type === "all" || type === "booking"
      ? db.booking.findMany({
          where: bookingWhere,
          orderBy: { deletedAt: "desc" },
          take: upTo,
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
        })
      : Promise.resolve([]),
    type === "booking"
      ? Promise.resolve([])
      : db.trashItem.findMany({
          where: type === "all" ? itemSearch : { ...itemSearch, kind: type },
          orderBy: { deletedAt: "desc" },
          take: upTo,
          select: {
            id: true,
            kind: true,
            label: true,
            detail: true,
            deletedAt: true,
            deletedById: true,
          },
        }),
  ]);

  const deleterIds = [
    ...new Set(
      [...bookings, ...items].map((r) => r.deletedById).filter(Boolean),
    ),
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

  const fateOf = (deletedAt: Date, kept: boolean) => {
    if (kept)
      return { fate: "Kept: has a payment", fateTone: "neutral" as const };
    const daysLeft = Math.max(
      0,
      Math.ceil(
        (deletedAt.getTime() + TRASH_RETENTION_DAYS * DAY_MS - now) / DAY_MS,
      ),
    );
    if (daysLeft === 0) return { fate: "Tonight", fateTone: "bad" as const };
    return {
      fate: `In ${daysLeft} day${daysLeft === 1 ? "" : "s"}`,
      fateTone: daysLeft <= 3 ? ("warn" as const) : ("neutral" as const),
    };
  };

  const merged: (TrashRow & { at: number })[] = [
    ...bookings.map((b) => {
      const deletedAt = b.deletedAt as Date;
      const client =
        b.user?.name?.trim() ||
        b.user?.email ||
        b.guestName?.trim() ||
        b.guestEmail ||
        "Guest";
      return {
        key: `b:${b.id}`,
        kindLabel: TRASH_KINDS.booking.label,
        title: `${formatMdy(b.pickupAt, timezone)} ${formatClock(b.pickupAt, timezone)} · ${client}`,
        detail: [
          b.serviceType?.name ?? "Ride",
          statusBadge(b.status).label,
          tz.formatMoney(b.totalCents ?? 0, "USD"),
        ].join(" · "),
        href: `/admin/bookings/${b.id}`,
        deletedLabel: tz.formatDateTime(deletedAt, timezone),
        deletedBy: b.deletedById
          ? (deleterName.get(b.deletedById) ?? null)
          : null,
        ...fateOf(deletedAt, Boolean(b.payment)),
        at: deletedAt.getTime(),
      };
    }),
    ...items.map((t) => ({
      key: `t:${t.id}`,
      kindLabel: isTrashKind(t.kind) ? TRASH_KINDS[t.kind].label : t.kind,
      title: t.label,
      detail: t.detail,
      // People open their own page in the Trash, with Restore on it.
      href:
        t.kind === "user" || t.kind === "driver"
          ? `/admin/trash/${t.id}`
          : null,
      deletedLabel: tz.formatDateTime(t.deletedAt, timezone),
      deletedBy: t.deletedById
        ? (deleterName.get(t.deletedById) ?? null)
        : null,
      ...fateOf(t.deletedAt, false),
      at: t.deletedAt.getTime(),
    })),
  ]
    .sort((a, b) => b.at - a.at)
    .slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const rows: TrashRow[] = merged.map(({ at, ...r }) => {
    void at;
    return r;
  });

  const options = [
    { value: "all", label: "Everything", count: total },
    ...(Object.keys(TRASH_KINDS) as TrashKind[]).map((k) => ({
      value: k,
      label: TRASH_KINDS[k].plural,
      count: counts[k] ?? 0,
    })),
  ];

  const pageHref = (n: number) => {
    const usp = new URLSearchParams();
    if (type !== "all") usp.set("type", type);
    if (q) usp.set("q", q);
    if (n > 1) usp.set("page", String(n));
    const qs = usp.toString();
    return `/admin/trash${qs ? `?${qs}` : ""}`;
  };

  return (
    <section className={styles.container}>
      <header className={styles.header}>
        <h1 className={`${styles.heading} h2`}>Trash</h1>
        <p className={styles.subcopy}>
          Everything you delete (bookings, users, drivers, corporate accounts,
          inquiries, draft invoices, discount codes, services, vehicles, vehicle
          categories and airports) stays here for {TRASH_RETENTION_DAYS} days,
          then it&apos;s deleted for good. Bookings with a payment on file are
          never deleted automatically.
        </p>
        <div className={styles.filters}>
          <TrashSearch key={q} type={type} defaultValue={q} />
          <TrashTypeFilter value={type} q={q} options={options} />
        </div>
      </header>

      {rows.length === 0 ? (
        <div className={styles.emptyCard}>
          <div className={styles.emptyTitle}>
            {q
              ? `Nothing in the Trash matches “${q}”`
              : type === "all"
                ? "The Trash is empty"
                : `No ${TRASH_KINDS[type].plural.toLowerCase()} in the Trash`}
          </div>
          <div className='miniNote'>
            {q
              ? type === "all"
                ? "Try a name, an email, a code or part of an address."
                : "Try another word, or show everything."
              : `What you delete shows up here for ${TRASH_RETENTION_DAYS} days.`}
          </div>
        </div>
      ) : (
        <TrashList key={`${type}-${page}`} rows={rows} />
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
            Page {page} of {pages} · {shownTotal} {q ? "matches" : "items"}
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
