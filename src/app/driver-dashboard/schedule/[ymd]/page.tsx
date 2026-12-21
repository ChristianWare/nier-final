/* eslint-disable @typescript-eslint/no-explicit-any */
import { StatusTip } from "@/components/admin/RideBadges/RideBadges";
import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { BookingStatus } from "@prisma/client";
import styles from "./DriverScheduleDayPage.module.css";
import { auth } from "../../../../../auth";
import { db } from "@/lib/db";
import { getCompanySettings } from "../../../../../actions/admin/companySettings";
import * as tz from "@/lib/timezone";
import Arrow from "@/components/shared/icons/Arrow/Arrow";
import Button from "@/components/shared/Button/Button";

import RouteDot from "@/components/shared/RouteDot/RouteDot";
import {
  isTripPrivate,
  privateAddress,
  privateName,
} from "@/lib/tripPrivacy";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseYmd(ymd: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function startOfDayFromYmd(ymd: { y: number; m: number; d: number }, timeZone: string) {
  const noon = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, 12, 0, 0));
  return tz.startOfDay(noon, timeZone);
}

function endOfDayFromYmd(
  ymd: { y: number; m: number; d: number },
  timeZone: string,
) {
  const noon = new Date(Date.UTC(ymd.y, ymd.m - 1, ymd.d, 12, 0, 0));
  const sod = tz.startOfDay(noon, timeZone);
  return new Date(sod.getTime() + 24 * 60 * 60 * 1000 - 1);
}

function formatDayLabel(ymd: { y: number; m: number; d: number }, timeZone: string) {
  const date = new Date(ymd.y, ymd.m - 1, ymd.d);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(date);
}

function formatTime(date: Date, timeZone: string) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

function formatMoney(cents: number, currency = "USD") {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    PENDING_REVIEW: "Pending",
    PENDING_PAYMENT: "Payment due",
    CONFIRMED: "Confirmed",
    ASSIGNED: "Assigned",
    EN_ROUTE: "En route",
    ARRIVED: "Arrived",
    IN_PROGRESS: "In progress",
    COMPLETED: "Completed",
    CANCELLED: "Cancelled",
    NO_SHOW: "No-show",
  };
  return labels[status] || status.replaceAll("_", " ");
}

function badgeTone(status: string) {
  if (status === "COMPLETED") return "good";
  if (status === "CONFIRMED" || status === "ASSIGNED") return "good";
  if (status === "EN_ROUTE" || status === "ARRIVED" || status === "IN_PROGRESS")
    return "accent";
  if (status === "CANCELLED" || status === "NO_SHOW") return "bad";
  return "neutral";
}

async function resolveSessionUserId(session: any): Promise<string | null> {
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

export default async function DriverScheduleDayPage({
  params,
}: {
  params: Promise<{ ymd: string }>;
}) {
  const { ymd } = await params;

  const session = await auth();
  if (!session) redirect("/login?next=/driver-dashboard");

  const roles = (session.user as any)?.roles as string[] | undefined;
  const hasAccess = Array.isArray(roles)
    ? roles.includes("DRIVER") || roles.includes("ADMIN")
    : false;

  if (!hasAccess) redirect("/");

  const driverId = await resolveSessionUserId(session);
  if (!driverId) redirect("/");

  const parsed = parseYmd(ymd);
  if (!parsed) notFound();

  const { timezone: companyTz } = await getCompanySettings();

  const dayStart = startOfDayFromYmd(parsed, companyTz);
  const dayEnd = endOfDayFromYmd(parsed, companyTz);
  const dayLabel = formatDayLabel(parsed, companyTz);

  const trips = await db.booking.findMany({
    where: {
      pickupAt: { gte: dayStart, lte: dayEnd },
      status: {
        notIn: [
          BookingStatus.CANCELLED,
          BookingStatus.REFUNDED,
          BookingStatus.NO_SHOW,
        ],
      },
      assignment: { driverId },
    },
    orderBy: { pickupAt: "asc" },
    include: {
      user: { select: { name: true, email: true, phone: true } },
      serviceType: { select: { name: true } },
      vehicle: { select: { name: true } },
      assignment: {
        include: {
          vehicleUnit: { select: { name: true } },
        },
      },
    },
  });

  const totalEarnings = trips.reduce(
    (sum, t) => sum + (t.assignment?.driverPaymentCents ?? 0),
    0,
  );

  return (
    <section className={styles.container}>
      <header className={styles.header}>
        <Link href='/driver-dashboard' className={`${styles.backBtn} backBtn`}>
          <Arrow className='backArrow' /> Back to Dashboard
        </Link>

        <div className={styles.headerTop}>
          <div className={styles.top}>
            <h1 className={`${styles.heading} h2`}>{dayLabel}</h1>
            <div className={styles.meta}>
              <span>
                <strong>{trips.length}</strong> trip
                {trips.length !== 1 ? "s" : ""}
              </span>
              {totalEarnings > 0 && (
                <span className={styles.metaSep}>
                  • <strong>{formatMoney(totalEarnings)}</strong> earnings
                </span>
              )}
            </div>
          </div>
        </div>
      </header>

      {trips.length === 0 ? (
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>No trips scheduled</p>
          <p className={styles.emptyCopy}>
            You don&apos;t have any trips assigned for this day.
          </p>
        </div>
      ) : (
        <div className={styles.tripsList}>
          {trips.map((trip) => {
            // Finished rides: short name, area only, no phone or notes.
            const isPrivate = isTripPrivate(trip.status);
            const fullName =
              trip.user?.name?.trim() || trip.guestName?.trim() || "Customer";
            const customerName = isPrivate ? privateName(fullName) : fullName;
            const customerPhone = isPrivate
              ? null
              : trip.user?.phone || trip.guestPhone || null;
            const specialRequests = isPrivate ? null : trip.specialRequests;
            const vehicleName =
              trip.assignment?.vehicleUnit?.name || trip.vehicle?.name || null;
            const driverPay = trip.assignment?.driverPaymentCents ?? 0;

            return (
              <div key={trip.id} className={styles.tripCard}>
                <div className={styles.tripHeader}>
                  <div className={styles.tripTime}>
                    {formatTime(trip.pickupAt, companyTz)}
                  </div>
                  <StatusTip status={trip.status} audience='driver'>
                    <span className={`badge badge_${badgeTone(trip.status)}`}>
                      {statusLabel(trip.status)}
                    </span>
                  </StatusTip>
                </div>

                <div className={styles.tripBody}>
                  <div className={styles.tripRoute}>
                    <div className={styles.tripRouteItem}>
                      <span className={styles.routeIcon}>
                      <RouteDot kind='pickup' />
                    </span>
                      <div>
                        <div className={styles.routeLabel}>Pickup</div>
                        <div className={styles.routeAddress}>
                          {isPrivate
                            ? privateAddress(trip.pickupAddress)
                            : trip.pickupAddress}
                        </div>
                      </div>
                    </div>
                    <div className={styles.tripRouteItem}>
                      <span className={styles.routeIcon}>
                      <RouteDot kind='dropoff' />
                    </span>
                      <div>
                        <div className={styles.routeLabel}>Dropoff</div>
                        <div className={styles.routeAddress}>
                          {isPrivate
                            ? privateAddress(trip.dropoffAddress)
                            : trip.dropoffAddress}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className={styles.tripDetails}>
                    <div className={styles.tripDetail}>
                      <span className={styles.detailLabel}>Customer</span>
                      <span className={styles.detailValue}>{customerName}</span>
                    </div>
                    <div className={styles.tripDetail}>
                      <span className={styles.detailLabel}>Phone</span>
                      {isPrivate ? (
                        <span className={styles.detailValueMuted}>
                          Hidden after the ride · ask dispatch
                        </span>
                      ) : customerPhone ? (
                        <a
                          href={`tel:${customerPhone}`}
                          className={styles.detailValueLink}
                        >
                          {customerPhone}
                        </a>
                      ) : (
                        <span className={styles.detailValueMuted}>
                          Not provided
                        </span>
                      )}
                    </div>
                    <div className={styles.tripDetail}>
                      <span className={styles.detailLabel}>Service</span>
                      <span className={styles.detailValue}>
                        {trip.serviceType?.name ?? "—"}
                      </span>
                    </div>
                    {vehicleName && (
                      <div className={styles.tripDetail}>
                        <span className={styles.detailLabel}>Vehicle</span>
                        <span className={styles.detailValue}>
                          {vehicleName}
                        </span>
                      </div>
                    )}
                    {driverPay > 0 && (
                      <div className={styles.tripDetail}>
                        <span className={styles.detailLabel}>Your Pay</span>
                        <span
                          className={`${styles.detailValue} ${styles.detailValueGood}`}
                        >
                          {formatMoney(driverPay)}
                        </span>
                      </div>
                    )}
                  </div>

                  {(trip.passengers ||
                    trip.luggage ||
                    specialRequests) && (
                    <div className={styles.tripExtras}>
                      {trip.passengers && (
                        <span className={styles.extraPill}>
                          {trip.passengers} passenger
                          {trip.passengers !== 1 ? "s" : ""}
                        </span>
                      )}
                      {trip.luggage && (
                        <span className={styles.extraPill}>
                          {trip.luggage} bag{trip.luggage !== 1 ? "s" : ""}
                        </span>
                      )}
                      {specialRequests && (
                        <div className={styles.specialRequests}>
                          <span className={styles.detailLabel}>Notes:</span>{" "}
                          {specialRequests}
                        </div>
                      )}
                    </div>
                  )}

                  <div className={styles.tripActions}>
                    <Button
                      href={`/driver-dashboard/trips/${trip.id}`}
                      text='More Details'
                      btnType='blackReg'
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}