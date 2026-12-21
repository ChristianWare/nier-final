/* eslint-disable @typescript-eslint/no-explicit-any */
import { StatusTip } from "@/components/admin/RideBadges/RideBadges";
import styles from "./DriverProfilePage.module.css";
import { redirect } from "next/navigation";
import Link from "next/link";
import { db } from "@/lib/db";
import { auth } from "../../../../auth";
import { getCompanySettings } from "../../../../actions/admin/companySettings";
import * as tz from "@/lib/timezone";
import DefaultProfileImg from "../../../../public/images/areas/mesaii.jpg";
import Arrow from "@/components/shared/icons/Arrow/Arrow";
import ProfilePhotoUpload from "@/components/Driver/ProfilePhotoUpload/ProfilePhotoUpload";
import DriverEditProfileForm from "@/components/Driver/DriverEditProfileForm/DriverEditProfileForm";
import { privateAddress, privateName } from "@/lib/tripPrivacy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function formatMoney(cents: number, currency = "USD") {
  const n = (cents || 0) / 100;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(n);
}

function formatDate(d: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
  }).format(d);
}

function formatDateTime(d: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    CONFIRMED: "Confirmed",
    ASSIGNED: "Assigned",
    EN_ROUTE: "En Route",
    ARRIVED: "Arrived",
    IN_PROGRESS: "In Progress",
    COMPLETED: "Completed",
    CANCELLED: "Cancelled",
    NO_SHOW: "No-show",
  };
  return labels[status] || String(status).replaceAll("_", " ");
}

function badgeTone(status: string) {
  if (status === "CONFIRMED" || status === "ASSIGNED" || status === "COMPLETED")
    return "good";
  if (status === "EN_ROUTE" || status === "ARRIVED" || status === "IN_PROGRESS")
    return "accent";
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

export default async function DriverProfilePage() {
  const session = await auth();
  if (!session) redirect("/login?next=/driver-dashboard/profile");

  const roles = (session.user as any)?.roles as string[] | undefined;
  const hasAccess = Array.isArray(roles)
    ? roles.includes("DRIVER") || roles.includes("ADMIN")
    : false;

  if (!hasAccess) redirect("/");

  const driverIdOrNull = await resolveSessionUserId(session);
  if (!driverIdOrNull) redirect("/");
  const driverId: string = driverIdOrNull;

  const now = new Date();
  const { timezone: companyTz } = await getCompanySettings();

  const user = await db.user.findUnique({
    where: { id: driverId },
    include: {
      _count: { select: { driverAssignments: true } },
    },
  });

  if (!user) redirect("/");

  const profileImage = user.image ?? null;

  const completedTripsCount = await db.assignment.count({
    where: {
      driverId,
      booking: { status: "COMPLETED" },
    },
  });

  const monthStart = tz.startOfMonth(now, companyTz);
  const nextMonthStart = tz.addMonths(monthStart, 1, companyTz);

  const monthStats = await db.$queryRaw<any[]>`
    SELECT 
      COUNT(*) as count,
      COALESCE(SUM(a."driverPaymentCents"), 0) as earnings
    FROM "Assignment" a 
    JOIN "Booking" b ON b.id = a."bookingId"
    WHERE a."driverId" = ${driverId} 
      AND b.status = 'COMPLETED' 
      AND b."pickupAt" >= ${monthStart} 
      AND b."pickupAt" < ${nextMonthStart}
  `;

  const monthTrips = Number(monthStats[0]?.count || 0);
  const monthEarnings = Number(monthStats[0]?.earnings || 0);

  const yearStart = tz.startOfYear(now, companyTz);

  const ytdStats = await db.$queryRaw<any[]>`
    SELECT 
      COUNT(*) as count,
      COALESCE(SUM(a."driverPaymentCents"), 0) as earnings
    FROM "Assignment" a 
    JOIN "Booking" b ON b.id = a."bookingId"
    WHERE a."driverId" = ${driverId} 
      AND b.status = 'COMPLETED' 
      AND b."pickupAt" >= ${yearStart}
  `;

  const ytdTrips = Number(ytdStats[0]?.count || 0);
  const ytdEarnings = Number(ytdStats[0]?.earnings || 0);

  const upcomingTripsCount = await db.assignment.count({
    where: {
      driverId,
      booking: {
        pickupAt: { gte: now },
        status: {
          in: ["CONFIRMED", "ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"],
        },
      },
    },
  });

  const recentAssignments = await db.assignment.findMany({
    where: {
      driverId,
      booking: { status: "COMPLETED" },
    },
    orderBy: { booking: { pickupAt: "desc" } },
    take: 10,
    include: {
      booking: {
        select: {
          id: true,
          pickupAt: true,
          pickupAddress: true,
          dropoffAddress: true,
          status: true,
          serviceType: { select: { name: true } },
          user: { select: { name: true } },
          guestName: true,
        },
      },
    },
  });

  const avgEarnings = ytdTrips > 0 ? Math.round(ytdEarnings / ytdTrips) : 0;

  return (
    <section className={styles.container}>
      <header className={styles.header}>
        <Link href='/driver-dashboard' className={`${styles.backBtn} backBtn`}>
          <Arrow className='backArrow' /> Back to Dashboard
        </Link>
        <div className={styles.headerTop}>
          <div className={styles.top}>
            <div className={styles.profileSection}>
              <ProfilePhotoUpload
                currentImage={profileImage}
                userName={user.name || "Driver"}
                defaultImage={DefaultProfileImg}
              />
              <div className={styles.profileInfo}>
                <h1 className={`${styles.heading} h2`}>
                  {user.name || "Driver"}
                </h1>
                <div className={styles.badgesRow}>
                  <span className='badge badge_good'>DRIVER</span>
                  {roles?.includes("ADMIN") && (
                    <span className='badge badge_accent'>ADMIN</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      <div className={styles.grid}>
        {/* Account Details */}
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className='cardTitle h4'>Account Details</h2>
          </div>
          <div className={styles.cardBody}>
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Email</span>
              <span className={styles.infoValue}>{user.email}</span>
            </div>
            <div className={styles.infoRow}>
              <span className={styles.infoLabel}>Member Since</span>
              <span className={styles.infoValue}>
                {formatDateTime(user.createdAt, companyTz)}
              </span>
            </div>
            <DriverEditProfileForm
              initialName={user.name ?? null}
              initialPhone={(user as any).phone ?? null}
            />
          </div>
        </div>

        {/* Trip Statistics */}
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className='cardTitle h4'>Trip Statistics</h2>
          </div>
          <div className={styles.cardBody}>
            <div className={styles.statsGrid}>
              <div className={styles.statBox}>
                <div className={styles.statValue}>{completedTripsCount}</div>
                <div className={styles.statLabel}>Total Trips</div>
              </div>
              <div className={styles.statBox}>
                <div className={styles.statValue}>{upcomingTripsCount}</div>
                <div className={styles.statLabel}>Upcoming</div>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Links */}
        <div className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className='cardTitle h4'>Quick Links</h2>
          </div>
          <div className={styles.cardBody}>
            <div className={styles.quickLinks}>
              <Link href='/driver-dashboard/trips' className={styles.quickLink}>
                View All Trips
              </Link>
              <Link
                href='/driver-dashboard/earnings'
                className={styles.quickLink}
              >
                Earnings Details
              </Link>
              <Link
                href='/driver-dashboard/support'
                className={styles.quickLink}
              >
                Get Support
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className={styles.section}>
        <div className={styles.sectionHeader}>
          <h2 className='h4'>Earnings Summary</h2>
          <p className='miniNote'>Your earnings at a glance</p>
        </div>
        <div className={styles.kpiGrid}>
          <div className={`${styles.kpiCard} ${styles.tone_good}`}>
            <div className={styles.kpiTop}>
              <div className='emptyTitle underline'>This Month</div>
            </div>
            <div className='kpiValue'>{formatMoney(monthEarnings)}</div>
            <div className='miniNote'>{monthTrips} trips completed</div>
          </div>
          <div className={styles.kpiCard}>
            <div className={styles.kpiTop}>
              <div className='emptyTitle underline'>Year to Date</div>
            </div>
            <div className='kpiValue'>{formatMoney(ytdEarnings)}</div>
            <div className='miniNote'>{ytdTrips} trips completed</div>
          </div>
          <div className={styles.kpiCard}>
            <div className={styles.kpiTop}>
              <div className='emptyTitle underline'>Avg per Trip</div>
            </div>
            <div className='kpiValue'>{formatMoney(avgEarnings)}</div>
            <div className='miniNote'>Based on {ytdTrips} YTD trips</div>
          </div>
        </div>
      </div>

      {/* Recent Trips */}
      {recentAssignments.length > 0 && (
        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionHeaderTop}>
              <div>
                <h2 className='h4'>Recent Completed Trips</h2>
                <p className='miniNote'>Your last 10 completed trips</p>
              </div>
              <Link
                href='/driver-dashboard/trips?range=past'
                className='primaryBtn'
              >
                View All Trips
              </Link>
            </div>
          </div>
          <div className={styles.tableCard}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead className={styles.thead}>
                  <tr className={styles.trHead}>
                    <th className={styles.th}>Date</th>
                    <th className={styles.th}>Status</th>
                    <th className={styles.th}>Customer</th>
                    <th className={styles.th}>Service</th>
                    <th className={styles.th}>Route</th>
                    <th className={`${styles.th} ${styles.thRight}`}>
                      Earnings
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recentAssignments.map((a) => {
                    const b = a.booking;
                    const href = `/driver-dashboard/trips/${b.id}`;
                    // Completed rides: short name, area only.
                    const customerName = privateName(
                      b.user?.name?.trim() || b.guestName?.trim() || "Guest",
                    );
                    const pickupAddress = privateAddress(b.pickupAddress);
                    const dropoffAddress = privateAddress(b.dropoffAddress);

                    const pickupShort =
                      pickupAddress.length > 25
                        ? pickupAddress.slice(0, 25) + "..."
                        : pickupAddress;
                    const dropoffShort =
                      dropoffAddress.length > 25
                        ? dropoffAddress.slice(0, 25) + "..."
                        : dropoffAddress;

                    return (
                      <tr key={a.id} className={styles.tr}>
                        <td
                          className={styles.td}
                          data-label='Date'
                          style={{ position: "relative" }}
                        >
                          <Link
                            href={href}
                            className={styles.rowStretchedLink}
                            aria-label='Open trip'
                            style={{
                              position: "absolute",
                              inset: 0,
                              zIndex: 5,
                            }}
                          />
                          <Link href={href} className={styles.rowLink}>
                            {formatDate(b.pickupAt, companyTz)}
                          </Link>
                          <div className={styles.pickupMeta}>
                            <span className={styles.pill}>
                              {tz.formatEta(b.pickupAt, now)}
                            </span>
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
                            style={{
                              position: "absolute",
                              inset: 0,
                              zIndex: 5,
                            }}
                          />
                          <StatusTip status={b.status} audience='driver'>
                            <span
                              className={`badge badge_${badgeTone(b.status)}`}
                            >
                              {statusLabel(b.status)}
                            </span>
                          </StatusTip>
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
                            style={{
                              position: "absolute",
                              inset: 0,
                              zIndex: 5,
                            }}
                          />
                          {customerName}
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
                            style={{
                              position: "absolute",
                              inset: 0,
                              zIndex: 5,
                            }}
                          />
                          {b.serviceType?.name ?? "—"}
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
                            style={{
                              position: "absolute",
                              inset: 0,
                              zIndex: 5,
                            }}
                          />
                          <div className={styles.cellStack}>
                            <div className={styles.cellStrong}>
                              {pickupShort}
                            </div>
                            <div className={styles.cellSub}>
                              → {dropoffShort}
                            </div>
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
                            style={{
                              position: "absolute",
                              inset: 0,
                              zIndex: 5,
                            }}
                          />
                          <span className={styles.earningsValue}>
                            {a.driverPaymentCents
                              ? formatMoney(a.driverPaymentCents)
                              : "—"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Contact Support */}
      <div className={styles.section}>
        <div className={styles.supportCard}>
          <div className={styles.supportContent}>
            <h3 className='h4'>Need Help?</h3>
            <p className='miniNote'>
              If you have questions about your account, trips, or payments, our
              support team is here to help.
            </p>
          </div>
          <Link href='/driver-dashboard/support' className='primaryBtn'>
            Contact Support
          </Link>
        </div>
      </div>
    </section>
  );
}
