import { formatClock, formatMdy } from "@/lib/booking/statusBadge";
import Button from "@/components/shared/Button/Button";
import { paymentTag, statusBadge } from "@/lib/booking/rideBadges";
import RideBadges from "@/components/admin/RideBadges/RideBadges";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { BookingStatus } from "@prisma/client";
import { db } from "@/lib/db";
import * as tz from "@/lib/timezone";
import { getCompanySettings } from "../../../../../actions/admin/companySettings";
import { describeRange, getRangeWindow } from "@/lib/booking/bookingsRange";
import {
  driverStats,
  isNotClosedOut,
  loadReportRides,
} from "@/lib/reports/rideStats";
import BookingsTimeControls from "../../bookings/BookingsTimeControls";
import KpiCard from "../../reports/KpiCard";
import reportStyles from "../../reports/AdminReportsPage.module.css";
import DriverProfileForm from "./DriverProfileForm";
import styles from "../AdminDriversPage.module.css";
import userStyles from "../../users/[id]/UserDetailPage.module.css";
import {
  loadPersonDetail,
  PersonCards,
  PersonHeader,
  PersonRecent,
} from "../../users/[id]/personDetail";
import DeleteUserDangerZoneClient from "../../users/[id]/DeleteUserDangerZoneClient";
import AdminPhotoUpload from "@/components/admin/Adminphotoupload/Adminphotoupload";
import DefaultProfileImg from "../../../../../public/images/areas/mesaii.jpg";
import AdminDriversCalendarPanel from "@/components/admin/AdminDriversCalendarPanel/AdminDriversCalendarPanel";
import { startOfNextMonth } from "@/app/admin/lib/phxDates";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RANGES = [
  "all",
  "month",
  "week",
  "last12",
  "ytd",
  "year",
  "today",
  "next24",
  "next7",
  "upcoming",
  "range",
];
const PICKUP_ONLY = ["next24", "next7", "upcoming"];
const CALLED_OFF: BookingStatus[] = [
  "CANCELLED",
  "DECLINED",
  "REFUNDED",
  "NO_SHOW",
  "DRAFT",
];
const MONTH_OPTIONS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
].map((label, i) => ({ v: String(i + 1).padStart(2, "0"), label }));

// Rides that need a driver: upcoming, no driver, and not called off.
const NEEDS_DRIVER_SKIP: BookingStatus[] = [
  "CANCELLED",
  "DECLINED",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
  "NO_SHOW",
  "COMPLETED",
  "DRAFT",
];
const NEEDS_DRIVER_PER_PAGE = 10;
const RIDES_PER_PAGE = 10;
// Same rules as the admin calendar (Calendar → Driver Schedules).
const CALENDAR_SKIP: BookingStatus[] = ["CANCELLED", "NO_SHOW", "REFUNDED"];
const CALENDAR_UPCOMING: BookingStatus[] = [
  "CONFIRMED",
  "ASSIGNED",
  "EN_ROUTE",
  "ARRIVED",
  "IN_PROGRESS",
];

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

const ymd = (d: Date | null | undefined) =>
  d ? d.toISOString().slice(0, 10) : "";
const money = (cents: number) => tz.formatMoney(cents, "USD");

export default async function AdminDriverPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { id } = await params;
  const sp = await searchParams;

  const driver = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      image: true,
      roles: true,
      driverProfile: true,
    },
  });
  if (!driver) notFound();
  // No longer a driver (e.g. the role was just removed): their user page.
  if (!driver.roles.includes("DRIVER")) redirect(`/admin/users/${id}`);
  const person = await loadPersonDetail(id, { driverPage: true });
  const profile = driver.driverProfile;

  const range = RANGES.includes(sp.range ?? "") ? sp.range! : "month";
  const monthParam =
    sp.month && /^\d{4}-(0[1-9]|1[0-2])$/.test(sp.month) ? sp.month : undefined;
  const basis: "pickup" | "created" =
    sp.basis === "created" && !PICKUP_ONLY.includes(range)
      ? "created"
      : "pickup";

  const now = new Date();
  const { timezone } = await getCompanySettings();
  const today = tz.formatIsoDate(now, timezone);
  const todayStart = tz.startOfDay(now, timezone);
  const currentMonthKey = tz.monthKey(now, timezone);
  const selectedMonthKey = monthParam ?? currentMonthKey;
  const fromYmd = sp.from ?? today;
  const toYmd = sp.to ?? today;
  const win = getRangeWindow({
    now,
    timezone,
    range,
    fromYmd,
    toYmd,
    monthKey: selectedMonthKey,
  });
  const rangeLabel = describeRange({ range, win, now, timezone });
  const thisYear = tz.toLocalParts(now, timezone).y;
  const years = Array.from({ length: 6 }, (_, i) => String(thisYear - 4 + i));

  // This month's schedule (the calendar's Prev / Next load other months).
  const calMonthStart = tz.startOfMonth(now, timezone);
  const calMonthEnd = startOfNextMonth(calMonthStart, timezone);
  const [rides, calMonth, calTotal, calUpcoming] = await Promise.all([
    loadReportRides({
      dateField: basis === "created" ? "createdAt" : "pickupAt",
      window: win ?? null,
      driverId: id,
    }),
    db.assignment.findMany({
      where: {
        driverId: id,
        booking: {
          pickupAt: { gte: calMonthStart, lt: calMonthEnd },
          status: { notIn: CALENDAR_SKIP },
        },
      },
      select: { booking: { select: { pickupAt: true } } },
    }),
    db.assignment.count({
      where: { driverId: id, booking: { status: { notIn: CALENDAR_SKIP } } },
    }),
    db.assignment.count({
      where: {
        driverId: id,
        booking: { pickupAt: { gte: now }, status: { in: CALENDAR_UPCOMING } },
      },
    }),
  ]);
  const calCounts: Record<string, number> = {};
  for (const a of calMonth) {
    const k = tz.formatIsoDate(a.booking.pickupAt, timezone);
    calCounts[k] = (calCounts[k] ?? 0) + 1;
  }

  const stats = driverStats(rides, now, todayStart)[0];
  const sorted = [...rides].sort(
    (a, b) => b.pickupAt.getTime() - a.pickupAt.getTime(),
  );
  // Rides & pay: 10 a page. "page" is reset by the period controls.
  const ridePages = Math.max(1, Math.ceil(sorted.length / RIDES_PER_PAGE));
  const ridePageRaw = Number(sp.page);
  const ridePage = Number.isFinite(ridePageRaw)
    ? Math.min(Math.max(1, Math.floor(ridePageRaw)), ridePages)
    : 1;
  const pageRides = sorted.slice(
    (ridePage - 1) * RIDES_PER_PAGE,
    ridePage * RIDES_PER_PAGE,
  );
  const payable = rides.filter(
    (r) => r.status === "COMPLETED" || r.status === "PARTIALLY_REFUNDED",
  );
  const totals = payable.reduce(
    (t, r) => ({
      price: t.price + r.totalCents,
      pay: t.pay + (r.driverPayCents ?? 0),
      tip: t.tip + (r.driverTipCents ?? 0),
    }),
    { price: 0, pay: 0, tip: 0 },
  );

  // Statement downloads cover the same rides as this page.
  const period: Record<string, string> = win?.lt
    ? {
        period: "range",
        from: tz.formatIsoDate(win.gte, timezone),
        to: tz.formatIsoDate(new Date(win.lt.getTime() - 1), timezone),
      }
    : { period: "all" };
  const statementHref = (format: "pdf" | "csv") =>
    `/admin/reports/export?${new URLSearchParams({
      type: "drivers",
      driver: id,
      ...period,
      basis,
      format,
    }).toString()}`;

  const name = driver.name?.trim() || driver.email;

  // ── Rides that need a driver (10 a page, soonest first) ──
  const needsWhere = {
    assignment: { is: null },
    deletedAt: null,
    pickupAt: { gte: now },
    status: { notIn: NEEDS_DRIVER_SKIP },
  };
  const needsTotal = await db.booking.count({ where: needsWhere });
  const needsPages = Math.max(1, Math.ceil(needsTotal / NEEDS_DRIVER_PER_PAGE));
  const needsPageRaw = Number(sp.upage);
  const needsPage = Number.isFinite(needsPageRaw)
    ? Math.min(Math.max(1, Math.floor(needsPageRaw)), needsPages)
    : 1;
  const needsDriver = await db.booking.findMany({
    where: needsWhere,
    orderBy: { pickupAt: "asc" },
    skip: (needsPage - 1) * NEEDS_DRIVER_PER_PAGE,
    take: NEEDS_DRIVER_PER_PAGE,
    select: {
      id: true,
      pickupAt: true,
      status: true,
      pickupAddress: true,
      dropoffAddress: true,
      guestName: true,
      user: { select: { name: true, email: true } },
      serviceType: { select: { name: true } },
      vehicle: { select: { name: true } },
      payment: { select: { status: true } },
      tripGroup: { select: { paymentStatus: true, amountPaidCents: true } },
    },
  });
  // This driver's own rides on the same days, to flag clashes.
  const dayKey = (d: Date) => tz.formatIsoDate(d, timezone);
  const busy = new Map<string, Date[]>();
  if (needsDriver.length > 0) {
    const first = tz.startOfDay(needsDriver[0].pickupAt, timezone);
    const last = needsDriver[needsDriver.length - 1].pickupAt;
    const mine = await db.booking.findMany({
      where: {
        assignment: { driverId: id },
        deletedAt: null,
        status: { notIn: CALLED_OFF },
        pickupAt: {
          gte: first,
          lt: new Date(tz.startOfDay(last, timezone).getTime() + 86400000),
        },
      },
      select: { pickupAt: true },
      orderBy: { pickupAt: "asc" },
    });
    for (const m of mine) {
      const k = dayKey(m.pickupAt);
      busy.set(k, [...(busy.get(k) ?? []), m.pickupAt]);
    }
  }
  const pagedHref = (key: string, n: number, anchor: string) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(sp)) {
      if (typeof v === "string" && k !== key) q.set(k, v);
    }
    if (n > 1) q.set(key, String(n));
    const qs = q.toString();
    return `/admin/drivers/${id}${qs ? `?${qs}` : ""}#${anchor}`;
  };
  const needsHref = (n: number) => pagedHref("upage", n, "needs-driver");
  const ridesHref = (n: number) => pagedHref("page", n, "rides-pay");
  const isActive = profile?.active !== false;

  return (
    <section className={styles.container}>
      {/* Same header and cards as the user page (and its spacing) */}
      <div className={userStyles.container}>
        <PersonHeader
          data={person}
          backHref='/admin/drivers'
          backLabel='Back to drivers'
          photo={
            <AdminPhotoUpload
              userId={driver.id}
              currentImage={driver.image ?? null}
              userName={driver.name}
              defaultImage={DefaultProfileImg}
              size={96}
              ring
              initials={initialsOf(name) || "?"}
            />
          }
          extraBadges={
            <span className={`badge ${isActive ? "badge_good" : "badge_bad"}`}>
              {isActive ? "Active" : "Inactive"}
            </span>
          }
        />

        <PersonCards data={person} showPayment={false} showCorporate={false} />
      </div>

      <div className={`${userStyles.card} ${styles.spaced}`}>
        <div className={userStyles.cardHeader}>
          <h2 className='cardTitle h4'>Schedule</h2>
          <span className='miniNote'>
            Rides assigned to {name} each day. Click a day to see its rides.
          </span>
        </div>
        <div className={userStyles.cardBody}>
          <AdminDriversCalendarPanel
            single
            activeDrivers={[
              {
                id: driver.id,
                name: driver.name,
                email: driver.email,
                image: driver.image,
                upcomingCount: calUpcoming,
                totalAssignments: calTotal,
              },
            ]}
            inactiveDrivers={[]}
            initialDataByDriver={{ [driver.id]: calCounts }}
            initialMonth={currentMonthKey}
            todayYmd={today}
            timeZone={timezone}
          />
        </div>
      </div>

      <div className={`${userStyles.card} ${styles.spaced}`}>
        <div className={userStyles.cardHeader}>
          <h2 className='cardTitle h4'>Driver Activity</h2>
        </div>
        <div className={`${userStyles.cardBody} ${styles.activityBody}`}>
          <div className={styles.header}>
            <p className={styles.subcopy}>
              {profile && !profile.paidPerRide
                ? "Not paid per ride"
                : profile?.payPercent == null
                  ? "No pay rate set"
                  : `Pay rate ${profile.payPercent}% of the ride's full price`}
            </p>
            <BookingsTimeControls
              activeRange={range}
              basis={basis}
              basisTitle='Showing'
              years={years}
              monthOptions={MONTH_OPTIONS}
              selectedYear={selectedMonthKey.slice(0, 4)}
              selectedMonth={selectedMonthKey.slice(5, 7)}
              currentMonthKey={currentMonthKey}
              from={fromYmd}
              to={toYmd}
              rangeLabel={rangeLabel}
            />
          </div>

          <div className={reportStyles.kpiGrid}>
            <KpiCard
              label='Trips'
              value={String(stats?.trips ?? 0)}
              sub={rangeLabel}
            />
            <KpiCard
              label='Completed'
              value={String(stats?.completed ?? 0)}
              sub={`${stats?.upcoming ?? 0} upcoming`}
              tone='good'
            />
            <KpiCard
              label='Not closed out'
              value={String(stats?.notClosedOut ?? 0)}
              sub='Past rides still open'
              tone={(stats?.notClosedOut ?? 0) > 0 ? "warn" : "neutral"}
            />
            <KpiCard
              label='Completion rate'
              value={
                stats?.completionRate == null ? "—" : `${stats.completionRate}%`
              }
              sub='Of rides that should have happened'
            />
            <KpiCard
              label='Pay'
              value={tz.formatMoneyShort(stats?.basePayCents ?? 0, "USD")}
              sub={
                (stats?.payMissing ?? 0) > 0
                  ? `Not recorded on ${stats!.payMissing} completed rides`
                  : "Recorded on completed rides"
              }
            />
            <KpiCard
              label='Tips'
              value={tz.formatMoneyShort(stats?.tipCents ?? 0, "USD")}
              sub='Go to the driver in full'
              tone='good'
            />
          </div>

          <div className={styles.block} id='rides-pay'>
            <div className={styles.blockHead}>
              <h2 className='cardTitle h5'>Rides & pay · {rangeLabel}</h2>
              <div className={styles.downloads}>
                <span className='miniNote'>Pay statement:</span>
                <a className='tab' href={statementHref("pdf")}>
                  Download PDF
                </a>
                <a className='tab' href={statementHref("csv")}>
                  Download CSV
                </a>
              </div>
            </div>
            {sorted.length === 0 ? (
              <div className={styles.emptyCard}>
                <div className={styles.emptyTitle}>No rides in this period</div>
              </div>
            ) : (
              <div className={styles.tableCard}>
                <table className={styles.table}>
                  <thead>
                    <tr className={styles.theadRow}>
                      <th className={styles.th}>Pickup</th>
                      <th className={styles.th}>Booking</th>
                      <th className={styles.th}>Status</th>
                      <th className={`${styles.th} ${styles.num}`}>Price</th>
                      <th className={`${styles.th} ${styles.num}`}>Rate</th>
                      <th className={`${styles.th} ${styles.num}`}>Pay</th>
                      <th className={`${styles.th} ${styles.num}`}>Tip</th>
                      <th className={`${styles.th} ${styles.num}`}>Total</th>
                      <th
                        className={`${styles.th} ${styles.num}`}
                        aria-label='Details'
                      />
                    </tr>
                  </thead>
                  <tbody>
                    {pageRides.map((r) => {
                      const open = isNotClosedOut(r, todayStart);
                      const pay = r.driverPayCents ?? 0;
                      const tip = r.driverTipCents ?? 0;
                      return (
                        <tr key={r.id} className={styles.tr}>
                          <td className={styles.td}>
                            <div className={styles.dateCell}>
                              {formatMdy(r.pickupAt, timezone)}
                            </div>
                            <div className='miniNote'>
                              {formatClock(r.pickupAt, timezone)}
                            </div>
                          </td>
                          <td className={styles.td}>
                            <span className={styles.code}>
                              #{r.id.slice(0, 8).toUpperCase()}
                            </span>
                          </td>
                          <td className={styles.td}>
                            <RideBadges
                              status={statusBadge(r.status)}
                              payment={paymentTag({
                                status: r.status,
                                paymentStatus: r.ridePaymentStatus ?? null,
                                trip: r.trip ?? null,
                              })}
                            />
                            {open ? (
                              <div className={`miniNote ${styles.doc_warn}`}>
                                Not closed out
                              </div>
                            ) : null}
                          </td>
                          <td className={`${styles.td} ${styles.num}`}>
                            {money(r.totalCents)}
                          </td>
                          <td className={`${styles.td} ${styles.num}`}>
                            {pay > 0 && r.totalCents > 0
                              ? `${Math.round((pay / r.totalCents) * 1000) / 10}%`
                              : "—"}
                          </td>
                          <td className={`${styles.td} ${styles.num}`}>
                            {r.driverPayCents == null ? "—" : money(pay)}
                          </td>
                          <td className={`${styles.td} ${styles.num}`}>
                            {tip > 0 ? money(tip) : "—"}
                          </td>
                          <td className={`${styles.td} ${styles.num}`}>
                            {pay + tip > 0 ? money(pay + tip) : "—"}
                          </td>
                          <td className={`${styles.td} ${styles.num}`}>
                            <Button
                              href={`/admin/bookings/${r.id}`}
                              text='More Details'
                              btnType='blackReg'
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className={styles.tr}>
                      <td className={styles.td} colSpan={3}>
                        <strong>Completed rides ({payable.length})</strong>
                      </td>
                      <td className={`${styles.td} ${styles.num}`}>
                        <strong>{money(totals.price)}</strong>
                      </td>
                      <td className={styles.td} />
                      <td className={`${styles.td} ${styles.num}`}>
                        <strong>{money(totals.pay)}</strong>
                      </td>
                      <td className={`${styles.td} ${styles.num}`}>
                        <strong>{money(totals.tip)}</strong>
                      </td>
                      <td className={`${styles.td} ${styles.num}`}>
                        <strong>{money(totals.pay + totals.tip)}</strong>
                      </td>
                      <td className={styles.td} />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {ridePages > 1 ? (
              <nav className={styles.pager} aria-label='Rides & pay pages'>
                {ridePage > 1 ? (
                  <Link href={ridesHref(ridePage - 1)} className='tab'>
                    Prev
                  </Link>
                ) : (
                  <span className={`tab ${styles.pagerOff}`}>Prev</span>
                )}
                <span className='miniNote'>
                  Page {ridePage} of {ridePages} · {sorted.length} rides
                </span>
                {ridePage < ridePages ? (
                  <Link href={ridesHref(ridePage + 1)} className='tab'>
                    Next
                  </Link>
                ) : (
                  <span className={`tab ${styles.pagerOff}`}>Next</span>
                )}
              </nav>
            ) : null}
          </div>
        </div>
      </div>

      <div className={`${userStyles.card} ${styles.spaced}`}>
        <div className={userStyles.cardHeader}>
          <h2 className='cardTitle h4'>Driver Details</h2>
          <span className='miniNote'>
            Pay rate, documents, and what your accountant needs for 1099s.
          </span>
        </div>
        <div className={userStyles.cardBody}>
          <DriverProfileForm
            userId={driver.id}
            initial={{
              payPercent:
                profile?.payPercent == null ? "" : String(profile.payPercent),
              paidPerRide: profile?.paidPerRide ?? true,
              active: profile?.active ?? true,
              phone: driver.phone ?? "",
              legalName: profile?.legalName ?? "",
              mailingAddress: profile?.mailingAddress ?? "",
              w9ReceivedAt: ymd(profile?.w9ReceivedAt),
              licenseNumber: profile?.licenseNumber ?? "",
              licenseExpiresAt: ymd(profile?.licenseExpiresAt),
              permitExpiresAt: ymd(profile?.permitExpiresAt),
              insuranceExpiresAt: ymd(profile?.insuranceExpiresAt),
              backgroundCheckAt: ymd(profile?.backgroundCheckAt),
              notes: profile?.notes ?? "",
            }}
          />
        </div>
      </div>
      <div className={`${userStyles.container} ${styles.spaced}`}>
        <PersonRecent data={person} />
        <div className={userStyles.card} id='needs-driver'>
          <div className={userStyles.cardHeader}>
            <h2 className='cardTitle h4'>Rides That Need a Driver</h2>
            <span className='miniNote'>
              Upcoming rides with no driver yet, soonest first. Assign opens the
              booking on its Driver + Vehicle step with {name} already picked.
              {!isActive ? ` ${name} is marked inactive.` : ""}
            </span>
          </div>
          <div className={userStyles.cardBody}>
            {needsDriver.length === 0 ? (
              <div className={styles.emptyTitle}>
                Every upcoming ride has a driver
              </div>
            ) : (
              <div className={styles.plainTable}>
                <table className={styles.table}>
                  <tbody>
                    {needsDriver.map((b) => {
                      const clash = busy.get(dayKey(b.pickupAt)) ?? [];
                      const client =
                        b.user?.name?.trim() ||
                        b.guestName?.trim() ||
                        b.user?.email ||
                        "Guest";
                      return (
                        <tr key={b.id} className={styles.tr}>
                          <td className={`${styles.td} ${styles.upcomingCell}`}>
                            <div>
                              <div className={styles.dateCell}>
                                {formatMdy(b.pickupAt, timezone)}
                              </div>
                              <div className='miniNote'>
                                {formatClock(b.pickupAt, timezone)} ·{" "}
                                {b.serviceType?.name ?? "Ride"}
                                {b.vehicle?.name ? ` · ${b.vehicle.name}` : ""}
                              </div>
                            </div>
                            <RideBadges
                              status={statusBadge(b.status)}
                              payment={paymentTag({
                                status: b.status,
                                paymentStatus: b.payment?.status ?? null,
                                trip: b.tripGroup ?? null,
                              })}
                            />
                            <div className='miniNote'>
                              {client} · {b.pickupAddress} → {b.dropoffAddress}
                            </div>
                            {clash.length > 0 ? (
                              <div>
                                <span className='badge badge_warn'>
                                  Busy: {clash.length} ride
                                  {clash.length === 1 ? "" : "s"} that day (
                                  {clash
                                    .map((d) => formatClock(d, timezone))
                                    .join(", ")}
                                  )
                                </span>
                              </div>
                            ) : null}
                            <div>
                              <Button
                                href={`/admin/bookings/${b.id}?driver=${driver.id}#assign-section`}
                                text='Assign'
                                btnType='blackReg'
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {needsPages > 1 ? (
              <nav
                className={styles.pager}
                aria-label='Rides that need a driver'
              >
                {needsPage > 1 ? (
                  <Link href={needsHref(needsPage - 1)} className='tab'>
                    Prev
                  </Link>
                ) : (
                  <span className={`tab ${styles.pagerOff}`}>Prev</span>
                )}
                <span className='miniNote'>
                  Page {needsPage} of {needsPages} · {needsTotal} rides
                </span>
                {needsPage < needsPages ? (
                  <Link href={needsHref(needsPage + 1)} className='tab'>
                    Next
                  </Link>
                ) : (
                  <span className={`tab ${styles.pagerOff}`}>Next</span>
                )}
              </nav>
            ) : null}
          </div>
        </div>
        <DeleteUserDangerZoneClient
          userId={driver.id}
          userName={driver.name}
          userEmail={driver.email}
          afterDeleteHref='/admin/drivers'
        />
      </div>
    </section>
  );
}
