/* eslint-disable @typescript-eslint/no-explicit-any */
import { StatusTip } from "@/components/admin/RideBadges/RideBadges";
import styles from "./DriverTripsPage.module.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { Prisma, BookingStatus } from "@prisma/client";
import { auth } from "../../../../auth";
import { getCompanySettings } from "../../../../actions/admin/companySettings";
import * as tz from "@/lib/timezone";
import DriverSearchFormClient from "@/app/driver-dashboard/trips/DriverSearchFormClient";
import DriverClearFiltersButton from "@/app/driver-dashboard/trips/Driverclearfiltersbutton";
import DriverFilterSelectClient from "@/components/Driver/DriverFilterSelectClient/DriverFilterSelectClient";

import RouteDot from "@/components/shared/RouteDot/RouteDot";
import {
  FINISHED_TRIP_STATUSES,
  isTripPrivate,
  privateAddress,
  privateName,
} from "@/lib/tripPrivacy";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = [
  "ALL",
  "ASSIGNED",
  "EN_ROUTE",
  "ARRIVED",
  "IN_PROGRESS",
  "COMPLETED",
  "NO_SHOW",
  "CANCELLED",
] as const;

const RANGES = ["upcoming", "today", "next7", "month", "past"] as const;

const SORT_COLUMNS = [
  "pickup",
  "status",
  "customer",
  "service",
  "earnings",
] as const;
const SORT_ORDERS = ["asc", "desc"] as const;

type StatusFilter = (typeof STATUSES)[number];
type RangeFilter = (typeof RANGES)[number];
type SortColumn = (typeof SORT_COLUMNS)[number];
type SortOrder = (typeof SORT_ORDERS)[number];

type SearchParams = {
  status?: StatusFilter;
  range?: RangeFilter;
  q?: string;
  completed?: "1";
  future?: "1";
  customerType?: "all" | "guest" | "account" | "corporate";
  sort?: SortColumn;
  order?: SortOrder;
  page?: string;
};

type BadgeTone = "neutral" | "warn" | "good" | "accent" | "bad";

const PAGE_SIZE = 10;

function formatDate(d: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  }).format(d);
}

function formatTime(d: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

function formatMoneyFromCents(cents: number | null | undefined) {
  if (cents == null) return "—";
  const dollars = cents / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(dollars);
}

function getConfirmationCode(bookingId: string): string {
  return bookingId.slice(0, 8).toUpperCase();
}

function buildHref(
  base: string,
  params: Record<string, string | undefined | null>,
) {
  const usp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (!v) continue;
    const s = String(v).trim();
    if (!s) continue;
    usp.set(k, s);
  }
  const qs = usp.toString();
  return qs ? `${base}?${qs}` : base;
}

function clampPage(raw: string | undefined) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 1) return 1;
  return Math.floor(n);
}

function statusLabel(status: BookingStatus) {
  switch (status) {
    case "ASSIGNED":
      return "Assigned";
    case "CONFIRMED":
      return "Confirmed";
    case "EN_ROUTE":
      return "En Route";
    case "ARRIVED":
      return "Arrived";
    case "IN_PROGRESS":
      return "In Progress";
    case "COMPLETED":
      return "Completed";
    case "CANCELLED":
      return "Cancelled";
    case "NO_SHOW":
      return "No-Show";
    default:
      return String(status).replaceAll("_", " ");
  }
}

function statusTabLabel(status: StatusFilter): string {
  switch (status) {
    case "ALL":
      return "All";
    case "ASSIGNED":
      return "Assigned";
    case "EN_ROUTE":
      return "En Route";
    case "ARRIVED":
      return "Arrived";
    case "IN_PROGRESS":
      return "In Progress";
    case "COMPLETED":
      return "Completed";
    case "CANCELLED":
      return "Cancelled";
    case "NO_SHOW":
      return "No-Show";
    default:
      return String(status).replaceAll("_", " ");
  }
}

function badgeTone(status: BookingStatus): BadgeTone {
  if (status === "ASSIGNED" || status === "CONFIRMED") return "good";
  if (status === "EN_ROUTE" || status === "ARRIVED" || status === "IN_PROGRESS")
    return "accent";
  if (status === "COMPLETED") return "good";
  if (status === "CANCELLED" || status === "NO_SHOW") return "bad";
  return "neutral";
}

async function resolveSessionUserId(session: any) {
  const direct =
    (session?.user?.id as string | undefined) ??
    (session?.user?.userId as string | undefined);

  if (direct) return direct;

  const email = session?.user?.email ?? null;
  if (!email) return null;

  const u = await db.user.findUnique({
    where: { email },
    select: { id: true },
  });

  return u?.id ?? null;
}

function safeStatus(v: any): StatusFilter {
  return STATUSES.includes(v) ? v : "ALL";
}

function safeRange(v: any): RangeFilter {
  return RANGES.includes(v) ? v : "upcoming";
}

function safeSort(v: any): SortColumn | undefined {
  return SORT_COLUMNS.includes(v) ? v : undefined;
}

function safeOrder(v: any): SortOrder {
  return SORT_ORDERS.includes(v) ? v : "asc";
}

function safeCustomerType(v: any): "all" | "guest" | "account" | "corporate" {
  const valid = ["all", "guest", "account", "corporate"];
  return valid.includes(v) ? v : "all";
}

function buildWhere(args: {
  now: Date;
  driverId: string;
  status: StatusFilter;
  range: RangeFilter;
  completed: boolean;
  future: boolean;
  customerType: string;
  q?: string;
  timeZone: string;
}) {
  const { now, driverId, status, range, q, timeZone } = args;

  const where: Prisma.BookingWhereInput = {
    assignment: { driverId },
  };

  const todayStart = tz.startOfDay(now, timeZone);
  const tomorrowStart = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000);
  const next7d = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  const monthStart = tz.startOfMonth(now, timeZone);
  const nextMonthStart = tz.addMonths(monthStart, 1, timeZone);

  let pickupAtFilter: Prisma.DateTimeFilter | undefined;

  if (range === "upcoming") pickupAtFilter = { gte: now };
  if (range === "today")
    pickupAtFilter = { gte: todayStart, lt: tomorrowStart };
  if (range === "next7") pickupAtFilter = { gte: now, lt: next7d };
  if (range === "month")
    pickupAtFilter = { gte: monthStart, lt: nextMonthStart };
  if (range === "past") pickupAtFilter = { lt: now };

  if (pickupAtFilter) where.pickupAt = pickupAtFilter;

  if (status !== "ALL") {
    where.status = status as BookingStatus;
  }

  const needle = (q ?? "").trim();
  if (needle) {
    const isConfirmationCode = /^[A-Za-z0-9]{6,8}$/i.test(needle);

    const existingAnd = Array.isArray(where.AND)
      ? where.AND
      : where.AND
        ? [where.AND]
        : [];

    // Names, phones and addresses only find rides that aren't over yet;
    // once a ride is finished those details are hidden from the driver, so
    // searching for them mustn't reveal which ride they belong to.
    const searchConditions: Prisma.BookingWhereInput[] = [
      { id: { contains: needle, mode: "insensitive" } },
      {
        status: { notIn: [...FINISHED_TRIP_STATUSES] as BookingStatus[] },
        OR: [
          { guestName: { contains: needle, mode: "insensitive" } },
          { guestPhone: { contains: needle, mode: "insensitive" } },
          { pickupAddress: { contains: needle, mode: "insensitive" } },
          { dropoffAddress: { contains: needle, mode: "insensitive" } },
          { user: { is: { name: { contains: needle, mode: "insensitive" } } } },
          {
            user: { is: { phone: { contains: needle, mode: "insensitive" } } },
          },
        ],
      },
    ];

    if (isConfirmationCode) {
      searchConditions.push({
        id: { startsWith: needle.toLowerCase(), mode: "insensitive" },
      });
    }

    where.AND = [
      ...existingAnd,
      {
        OR: searchConditions,
      },
    ];
  }

  // Customer type filter
  const ct = args.customerType ?? "all";
  if (ct === "guest") {
    where.userId = null;
    where.corporateAccountId = null;
  } else if (ct === "account") {
    where.userId = { not: null };
    where.corporateAccountId = null;
  } else if (ct === "corporate") {
    where.corporateAccountId = { not: null };
  }

  // Trip quick filters (override range + status)
  if (args.completed) {
    where.status = "COMPLETED" as BookingStatus;
    delete where.pickupAt;
  }

  if (args.future) {
    where.pickupAt = { gte: args.now };
    where.status = {
      notIn: ["COMPLETED", "CANCELLED", "NO_SHOW"] as BookingStatus[],
    };
  }

  return where;
}

function buildOrderBy(
  sort: SortColumn | undefined,
  order: SortOrder,
  range: RangeFilter,
): Prisma.BookingOrderByWithRelationInput[] {
  if (sort) {
    const direction =
      order === "asc" ? Prisma.SortOrder.asc : Prisma.SortOrder.desc;

    switch (sort) {
      case "pickup":
        return [{ pickupAt: direction }];
      case "status":
        return [{ status: direction }];
      case "customer":
        return [{ user: { name: direction } }, { guestName: direction }];
      case "service":
        return [{ serviceType: { name: direction } }];
      case "earnings":
        return [{ assignment: { driverPaymentCents: direction } }];
      default:
        return [{ pickupAt: direction }];
    }
  }

  if (range === "past") {
    return [{ pickupAt: Prisma.SortOrder.desc }];
  }
  return [{ pickupAt: Prisma.SortOrder.asc }];
}

export default async function DriverTripsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const session = await auth();
  if (!session) redirect("/login?next=/driver-dashboard/trips");

  const roles = (session.user as any)?.roles as string[] | undefined;
  const hasAccess = Array.isArray(roles)
    ? roles.includes("DRIVER") || roles.includes("ADMIN")
    : false;

  if (!hasAccess) redirect("/");

  const driverIdOrNull = await resolveSessionUserId(session);
  if (!driverIdOrNull) redirect("/");
  const driverId: string = driverIdOrNull;

  const sp = await searchParams;

  const status = safeStatus(sp.status) as StatusFilter;
  const range = safeRange(sp.range) as RangeFilter;
  const sort = safeSort(sp.sort);
  const order = safeOrder(sp.order);
  const customerType = safeCustomerType((sp as any).customerType);
  const completed = (sp as any).completed === "1";
  const future = (sp as any).future === "1";
  const page = clampPage(sp.page);
  const q = (sp.q ?? "").trim();
  const now = new Date();
  const { timezone: companyTz } = await getCompanySettings();

  const where = buildWhere({
    now,
    driverId,
    status,
    range,
    completed,
    future,
    customerType,
    q,
    timeZone: companyTz,
  });
  const orderBy = buildOrderBy(sort, order, range);

  const totalCount = await db.booking.count({ where });
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const skip = (safePage - 1) * PAGE_SIZE;

  const bookings = await db.booking.findMany({
    where,
    include: {
      user: { select: { name: true, email: true, phone: true } },
      serviceType: { select: { name: true } },
      vehicle: { select: { name: true } },
      assignment: {
        include: {
          vehicleUnit: { select: { name: true, plate: true } },
        },
      },
    },
    orderBy,
    skip,
    take: PAGE_SIZE,
  });

  // ── Count helper ──

  async function countFor(next: {
    status?: StatusFilter;
    range?: RangeFilter;
    completed?: boolean;
    future?: boolean;
    customerType?: string;
    q?: string;
  }) {
    const w = buildWhere({
      now,
      driverId,
      status: next.status ?? status,
      range: next.range ?? range,
      completed: typeof next.completed === "boolean" ? next.completed : false,
      future: typeof next.future === "boolean" ? next.future : false,
      customerType: next.customerType ?? customerType,
      q: next.q ?? q,
      timeZone: companyTz,
    });
    return db.booking.count({ where: w });
  }

  const [statusCountsArr, rangeCountsArr, futureCount, completedCount] =
    await Promise.all([
      Promise.all(
        STATUSES.map(async (s) => {
          const c = await countFor({ status: s, q });
          return [s, c] as const;
        }),
      ),
      Promise.all(
        RANGES.map(async (r) => {
          const c = await countFor({ range: r, q });
          return [r, c] as const;
        }),
      ),
      countFor({ future: true, q }),
      countFor({ completed: true, q }),
    ]);

  const statusCounts = Object.fromEntries(statusCountsArr) as Record<
    StatusFilter,
    number
  >;
  const rangeCounts = Object.fromEntries(rangeCountsArr) as Record<
    RangeFilter,
    number
  >;

  const baseParams: Record<string, string | undefined> = {
    status: status === "ALL" ? undefined : status,
    range: range === "upcoming" ? undefined : range,
    completed: completed ? "1" : undefined,
    future: future ? "1" : undefined,
    customerType: customerType !== "all" ? customerType : undefined,
    q: q.length ? q : undefined,
    sort: sort,
    order: sort ? order : undefined,
  };

  const hasActiveFilters =
    status !== "ALL" ||
    range !== "upcoming" ||
    completed ||
    future ||
    customerType !== "all" ||
    q.length > 0 ||
    sort !== undefined;

  const pageParams: Record<string, string | undefined> = {
    ...baseParams,
    page: safePage > 1 ? String(safePage) : undefined,
  };

  return (
    <section className={styles.container} aria-label='My Trips'>
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div className={styles.top}>
            <Link href='/driver-dashboard' className={styles.backLink}>
              ← Back to Dashboard
            </Link>
            <h1 className={`${styles.heading} h2`}>My Trips</h1>
          </div>

          <div className={styles.meta}>
            <strong style={{ fontSize: "1.4rem" }}>{totalCount}</strong> trips
            {totalCount > 0 ? (
              <span className={styles.metaSep}>
                • Page <strong className='emptyTitleSmall'>{safePage}</strong>{" "}
                of <strong className='emptyTitleSmall'>{totalPages}</strong>
              </span>
            ) : null}
          </div>
        </div>

        <div className={styles.filters}>
          {/* Dropdown row: Time · Status · Customer type */}
          <div className={styles.filterRow}>
            <DriverFilterSelectClient
              label='Time'
              paramName='range'
              defaultValue='upcoming'
              current={baseParams}
              options={[
                {
                  value: "upcoming",
                  label: "Upcoming",
                  count: rangeCounts.upcoming,
                },
                {
                  value: "today",
                  label: "Today",
                  count: rangeCounts.today,
                },
                {
                  value: "next7",
                  label: "Next 7 days",
                  count: rangeCounts.next7,
                },
                {
                  value: "month",
                  label: "This month",
                  count: rangeCounts.month,
                },
                {
                  value: "past",
                  label: "Past trips",
                  count: rangeCounts.past,
                },
              ]}
            />

            <DriverFilterSelectClient
              label='Status'
              paramName='status'
              defaultValue='ALL'
              current={baseParams}
              options={STATUSES.map((s) => ({
                value: s,
                label: statusTabLabel(s),
                count: statusCounts[s],
              }))}
            />

            <DriverFilterSelectClient
              label='Customer type'
              paramName='customerType'
              defaultValue='all'
              current={baseParams}
              options={[
                { value: "all", label: "All customers" },
                { value: "guest", label: "Guest" },
                { value: "account", label: "Account" },
                { value: "corporate", label: "Corporate" },
              ]}
            />
          </div>
          {/* Trip Filters (checkboxes) */}
          <DriverTripFilters
            current={baseParams}
            counts={{
              future: futureCount,
              completed: completedCount,
            }}
          />
          Clear All Filters
          <div className={styles.filterGroup} style={{ width: "fit-content" }}>
            <DriverClearFiltersButton hasActiveFilters={hasActiveFilters} />
          </div>
        </div>

        <DriverSearchFormClient current={baseParams} defaultValue={q} />

        <Pagination
          totalCount={totalCount}
          page={safePage}
          totalPages={totalPages}
          current={pageParams}
        />
      </header>

      {bookings.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No trips found.</p>
          <p className={styles.emptyCopy}>
            Try adjusting filters or check back later for new assignments.
          </p>
        </div>
      ) : (
        <div className={styles.tableCard}>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead className={styles.thead}>
                <tr className={styles.trHead}>
                  <SortableHeader
                    label='Pickup'
                    column='pickup'
                    currentSort={sort}
                    currentOrder={order}
                    baseParams={baseParams}
                  />
                  <SortableHeader
                    label='Status'
                    column='status'
                    currentSort={sort}
                    currentOrder={order}
                    baseParams={baseParams}
                  />
                  <SortableHeader
                    label='Customer'
                    column='customer'
                    currentSort={sort}
                    currentOrder={order}
                    baseParams={baseParams}
                  />
                  <th className={styles.th}>Route</th>
                  <SortableHeader
                    label='Service'
                    column='service'
                    currentSort={sort}
                    currentOrder={order}
                    baseParams={baseParams}
                  />
                  <th className={styles.th}>Pax/Bags</th>
                  <SortableHeader
                    label='Earnings'
                    column='earnings'
                    currentSort={sort}
                    currentOrder={order}
                    baseParams={baseParams}
                    align='right'
                  />
                  <th className={`${styles.th} ${styles.thRight}`}></th>
                </tr>
              </thead>

              <tbody>
                {bookings.map((b) => {
                  const href = `/driver-dashboard/trips/${b.id}`;
                  const pickupEta = tz.formatEta(b.pickupAt, now);
                  const confirmationCode = getConfirmationCode(b.id);

                  // Finished rides: no phone, short name, area only.
                  const isPrivate = isTripPrivate(b.status);
                  const fullName =
                    b.user?.name?.trim() || b.guestName?.trim() || "Customer";
                  const customerName = isPrivate
                    ? privateName(fullName)
                    : fullName;
                  const customerPhone = isPrivate
                    ? null
                    : b.user?.phone?.trim() || b.guestPhone?.trim() || null;
                  const pickupAddress = isPrivate
                    ? privateAddress(b.pickupAddress)
                    : b.pickupAddress;
                  const dropoffAddress = isPrivate
                    ? privateAddress(b.dropoffAddress)
                    : b.dropoffAddress;

                  const earnings = b.assignment?.driverPaymentCents ?? null;
                  const tone = badgeTone(b.status as BookingStatus);

                  const pickupShort =
                    pickupAddress.length > 30
                      ? pickupAddress.slice(0, 30) + "..."
                      : pickupAddress;
                  const dropoffShort =
                    dropoffAddress.length > 30
                      ? dropoffAddress.slice(0, 30) + "..."
                      : dropoffAddress;

                  return (
                    <tr key={b.id} className={styles.tr}>
                      <td
                        className={styles.td}
                        data-label='Pickup'
                        style={{ position: "relative" }}
                      >
                        <Link
                          href={href}
                          className={styles.rowStretchedLink}
                          aria-label='Open trip'
                          style={{ position: "absolute", inset: 0, zIndex: 5 }}
                        />
                        <div className={styles.pickupCell}>
                          <Link href={href} className={styles.rowLink}>
                            {formatDate(b.pickupAt, companyTz)} @{" "}
                            {formatTime(b.pickupAt, companyTz)}
                          </Link>
                          <div className={styles.pickupMeta}>
                            <span className={styles.pill}>{pickupEta}</span>
                            <span
                              className={styles.confirmationCode}
                              title='Confirmation Code'
                            >
                              #{confirmationCode}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td
                        className={styles.td}
                        data-label='Status'
                        style={{ position: "relative" }}
                      >
                        <Link
                          href={href}
                          className={styles.rowStretchedLink}
                          aria-hidden='true'
                          tabIndex={-1}
                          style={{ position: "absolute", inset: 0, zIndex: 5 }}
                        />
                        <div className={styles.pickupMeta}>
                          <StatusTip status={b.status} audience='driver'>
                            <span className={`badge badge_${tone}`}>
                              {statusLabel(b.status as BookingStatus)}
                            </span>
                          </StatusTip>
                        </div>
                      </td>

                      <td
                        className={styles.td}
                        data-label='Customer'
                        style={{ position: "relative" }}
                      >
                        <Link
                          href={href}
                          className={styles.rowStretchedLink}
                          aria-hidden='true'
                          tabIndex={-1}
                          style={{ position: "absolute", inset: 0, zIndex: 5 }}
                        />
                        <div className={styles.cellStack}>
                          <Link href={href} className={styles.rowLink}>
                            {customerName}
                          </Link>
                          {customerPhone && (
                            <div className={styles.cellSub}>
                              {customerPhone}
                            </div>
                          )}
                        </div>
                      </td>

                      <td
                        className={styles.td}
                        data-label='Route'
                        style={{ position: "relative" }}
                      >
                        <Link
                          href={href}
                          className={styles.rowStretchedLink}
                          aria-hidden='true'
                          tabIndex={-1}
                          style={{ position: "absolute", inset: 0, zIndex: 5 }}
                        />
                        <div className={styles.routeCell}>
                          <div className={styles.routeFrom}>
                            <span className={styles.routeIcon}>
                              <RouteDot kind='pickup' />
                            </span>
                            {pickupShort}
                          </div>
                          <div className={styles.routeTo}>
                            <span className={styles.routeIcon}>
                              <RouteDot kind='dropoff' />
                            </span>
                            {dropoffShort}
                          </div>
                        </div>
                      </td>

                      <td
                        className={styles.td}
                        data-label='Service'
                        style={{ position: "relative" }}
                      >
                        <Link
                          href={href}
                          className={styles.rowStretchedLink}
                          aria-hidden='true'
                          tabIndex={-1}
                          style={{ position: "absolute", inset: 0, zIndex: 5 }}
                        />
                        <div className={styles.cellStack}>
                          <div className={styles.cellStrong}>
                            {b.serviceType?.name ?? "—"}
                          </div>
                          {b.assignment?.vehicleUnit && (
                            <div className={styles.cellSub}>
                              {b.assignment.vehicleUnit.name}
                            </div>
                          )}
                        </div>
                      </td>

                      <td
                        className={styles.td}
                        data-label='Pax/Bags'
                        style={{ position: "relative" }}
                      >
                        <Link
                          href={href}
                          className={styles.rowStretchedLink}
                          aria-hidden='true'
                          tabIndex={-1}
                          style={{ position: "absolute", inset: 0, zIndex: 5 }}
                        />
                        <div className={styles.cellStrong}>
                          {b.passengers} / {b.luggage}
                        </div>
                      </td>

                      <td
                        className={`${styles.td} ${styles.tdRight}`}
                        data-label='Earnings'
                        style={{ position: "relative" }}
                      >
                        <Link
                          href={href}
                          className={styles.rowStretchedLink}
                          aria-hidden='true'
                          tabIndex={-1}
                          style={{ position: "absolute", inset: 0, zIndex: 5 }}
                        />
                        <div className={styles.earningsCell}>
                          {formatMoneyFromCents(earnings)}
                        </div>
                      </td>

                      <td
                        className={`${styles.td} ${styles.tdRight}`}
                        data-label='Action'
                      >
                        <Link className='primaryBtn' href={href}>
                          View
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Pagination
        totalCount={totalCount}
        page={safePage}
        totalPages={totalPages}
        current={pageParams}
      />
    </section>
  );
}

/* ── Trip Filter Checkboxes ──────────────────────────────── */

function DriverTripFilters({
  current,
  counts,
}: {
  current: Record<string, string | undefined>;
  counts: {
    future: number;
    completed: number;
  };
}) {
  const futureOn = current.future === "1";
  const completedOn = current.completed === "1";

  const futureHref = buildHref("/driver-dashboard/trips", {
    ...current,
    future: futureOn ? undefined : "1",
    completed: undefined,
    page: undefined,
  });

  const completedHref = buildHref("/driver-dashboard/trips", {
    ...current,
    completed: completedOn ? undefined : "1",
    future: undefined,
    page: undefined,
  });

  return (
    <div className={styles.filterSection}>
      <div className={styles.filterTitle}>Trip Filters</div>
      <div className={styles.checkboxRow}>
        <CheckboxLink
          label='Future Trips'
          active={futureOn}
          href={futureHref}
          count={counts.future}
        />
        <CheckboxLink
          label='Completed'
          active={completedOn}
          href={completedHref}
          count={counts.completed}
        />
      </div>
    </div>
  );
}

function CheckboxLink({
  label,
  active,
  href,
  count,
}: {
  label: string;
  active: boolean;
  href: string;
  count: number;
}) {
  return (
    <Link
      className={`${styles.checkboxLink} ${active ? styles.checkboxActive : ""}`}
      href={href}
    >
      <span className={styles.checkboxBox}>
        {active && <span className={styles.checkmark}>✓</span>}
      </span>
      {label}
      <span className='countPill'>{count}</span>
    </Link>
  );
}

/* ── Sortable Header ──────────────────────────────────────── */

function SortableHeader({
  label,
  column,
  currentSort,
  currentOrder,
  baseParams,
  align,
}: {
  label: string;
  column: SortColumn;
  currentSort: SortColumn | undefined;
  currentOrder: SortOrder;
  baseParams: Record<string, string | undefined>;
  align?: "right";
}) {
  const isActive = currentSort === column;
  const nextOrder = isActive && currentOrder === "asc" ? "desc" : "asc";

  const href = buildHref("/driver-dashboard/trips", {
    ...baseParams,
    sort: column,
    order: nextOrder,
    page: undefined,
  });

  const indicator = isActive ? (currentOrder === "asc" ? " ↑" : " ↓") : "";

  return (
    <th
      className={`${styles.th} ${styles.thSortable} ${align === "right" ? styles.thRight : ""}`}
    >
      <Link href={href} className={styles.sortLink}>
        {label}
        {indicator}
      </Link>
    </th>
  );
}

/* ── Pagination ───────────────────────────────────────────── */

function Pagination({
  totalCount,
  page,
  totalPages,
  current,
}: {
  totalCount: number;
  page: number;
  totalPages: number;
  current: Record<string, string | undefined>;
}) {
  if (totalCount === 0) return null;

  const hasPrev = page > 1;
  const hasNext = page < totalPages;

  const prevHref = buildHref("/driver-dashboard/trips", {
    ...current,
    page: page - 1 > 1 ? String(page - 1) : undefined,
  });

  const nextHref = buildHref("/driver-dashboard/trips", {
    ...current,
    page: String(page + 1),
  });

  function getPageItems() {
    const items: Array<number | "…"> = [];
    const windowSize = 2;

    items.push(1);

    const start = Math.max(2, page - windowSize);
    const end = Math.min(totalPages - 1, page + windowSize);

    if (start > 2) items.push("…");
    for (let p = start; p <= end; p++) items.push(p);
    if (end < totalPages - 1) items.push("…");

    if (totalPages > 1) items.push(totalPages);

    return items;
  }

  const pageItems = getPageItems();

  return (
    <div className={styles.pagination}>
      <div className={styles.paginationLeft}>
        <span className={styles.paginationMeta}>
          Page <strong>{page}</strong> of <strong>{totalPages}</strong>
        </span>
      </div>

      <div className={styles.paginationRight}>
        {hasPrev ? (
          <Link className={styles.pageBtn} href={prevHref}>
            Prev
          </Link>
        ) : (
          <span className={`${styles.pageBtn} ${styles.pageBtnDisabled}`}>
            Prev
          </span>
        )}

        {pageItems.map((x, idx) => {
          if (x === "…") {
            return (
              <span
                key={`dots-${idx}`}
                className={`${styles.pageBtn} ${styles.pageBtnDisabled}`}
                aria-hidden='true'
              >
                …
              </span>
            );
          }

          const href = buildHref("/driver-dashboard/trips", {
            ...current,
            page: x > 1 ? String(x) : undefined,
          });

          const isActive = x === page;

          return isActive ? (
            <span
              key={x}
              className={`${styles.pageBtn} ${styles.pageBtnActive}`}
            >
              {x}
            </span>
          ) : (
            <Link key={x} className={styles.pageBtn} href={href}>
              {x}
            </Link>
          );
        })}

        {hasNext ? (
          <Link className={styles.pageBtn} href={nextHref}>
            Next
          </Link>
        ) : (
          <span className={`${styles.pageBtn} ${styles.pageBtnDisabled}`}>
            Next
          </span>
        )}
      </div>
    </div>
  );
}
