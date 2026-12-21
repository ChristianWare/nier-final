/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The parts of a person's admin page that the user page and the driver
 * page share: the data, the header (photo, name, roles), the cards
 * (account details, statistics, roles, card on file) and the recent
 * bookings / assignments tables.
 */
import { StatusTip } from "@/components/admin/RideBadges/RideBadges";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import Link from "next/link";
import styles from "./UserDetailPage.module.css";
import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import Button from "@/components/shared/Button/Button";
import RoleCheckboxForm from "@/components/admin/RoleCheckboxForm/RoleCheckboxForm";
import AdminPhotoUpload from "@/components/admin/Adminphotoupload/Adminphotoupload";
import DefaultProfileImg from "../../../../../public/images/areas/mesaii.jpg";
import Arrow from "@/components/shared/icons/Arrow/Arrow";
import { getCompanySettings } from "../../../../../actions/admin/companySettings";
import * as tz from "@/lib/timezone";
import EditUserProfileForm from "@/components/admin/EditUserProfileForm/EditUserProfileForm";
import AdminSaveCardForUser from "@/components/admin/AdminSaveCardForUser/AdminSaveCardForUser";
import DirtyFormProvider from "@/components/shared/DirtyFormProvider/DirtyFormProvider";
import { getStripePublishableKey, getStripe } from "@/lib/stripe";
import CorporateAccessForm from "@/components/admin/CorporateAccessForm/CorporateAccessForm";

export async function loadPersonDetail(
  id: string,
  opts: {
    /** The driver page: no card on file or corporate access, so skip
     *  looking them up (and the call to Stripe). */
    driverPage?: boolean;
  } = {},
) {
  const driverPage = opts.driverPage === true;
  const { timezone: companyTz } = await getCompanySettings();

  const [user, stripePublishableKey] = await Promise.all([
    db.user.findUnique({
      where: { id },
      include: {
        _count: { select: { bookings: true, driverAssignments: true } },
        corporateContacts: {
          where: { active: true },
          include: {
            corporateAccount: { select: { id: true, name: true } },
          },
        },
      },
    }),
    driverPage ? Promise.resolve(null) : getStripePublishableKey(),
  ]);
  if (!user) notFound();

  // Fetch saved cards for this user
  let initialCards: {
    id: string;
    brand: string;
    last4: string;
    exp_month: number;
    exp_year: number;
  }[] = [];
  const stripeCustomerId = user.stripeCustomerId ?? null;
  if (stripeCustomerId && !driverPage) {
    try {
      const stripe = await getStripe();
      const pmList = await stripe.paymentMethods.list({
        customer: stripeCustomerId,
        type: "card",
        limit: 10,
      });
      initialCards = pmList.data.map((pm) => ({
        id: pm.id,
        brand: pm.card?.brand ?? "unknown",
        last4: pm.card?.last4 ?? "????",
        exp_month: pm.card?.exp_month ?? 0,
        exp_year: pm.card?.exp_year ?? 0,
      }));
    } catch {
      // silently fail — component will show empty state
    }
  }

  const roles = (user.roles?.length ? user.roles : ["USER"]) as Role[];
  const isDriver = roles.includes("DRIVER");

  // Corporate accounts to link this user to (Manage roles → Corporate).
  const corporateAccounts = driverPage
    ? []
    : await db.corporateAccount.findMany({
        where: { status: "ACTIVE" },
        orderBy: { name: "asc" },
        select: { id: true, name: true },
      });
  const profileImage = user.image ?? null;

  const recentBookings = await db.booking.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: {
      id: true,
      pickupAt: true,
      pickupAddress: true,
      dropoffAddress: true,
      status: true,
      totalCents: true,
      serviceType: { select: { name: true } },
    },
  });

  const recentAssignments = isDriver
    ? await db.assignment.findMany({
        where: { driverId: user.id },
        orderBy: { assignedAt: "desc" },
        take: 10,
        include: {
          booking: {
            select: {
              id: true,
              pickupAt: true,
              pickupAddress: true,
              dropoffAddress: true,
              status: true,
              totalCents: true,
              serviceType: { select: { name: true } },
              user: { select: { name: true, email: true } },
              guestName: true,
              guestEmail: true,
            },
          },
        },
      })
    : [];

  return {
    user,
    roles,
    isDriver,
    stripePublishableKey,
    initialCards,
    corporateAccounts,
    profileImage,
    recentBookings,
    recentAssignments,
    companyTz,
  };
}

export type PersonDetail = Awaited<ReturnType<typeof loadPersonDetail>>;

export function PersonHeader({
  data,
  backHref = "/admin/users",
  backLabel = "Back to users",
  photo,
  extraBadges,
}: {
  data: PersonDetail;
  backHref?: string;
  backLabel?: string;
  /** Replaces the default photo (the driver page's ringed one). */
  photo?: ReactNode;
  /** More badges after the roles (e.g. Active / Inactive). */
  extraBadges?: ReactNode;
}) {
  const { user, roles, profileImage } = data;
  return (
    <header className={styles.header}>
      <Link href={backHref} className={`${styles.backBtn} backBtn`}>
        <Arrow className='backArrow' /> {backLabel}
      </Link>
      <div className={styles.headerTop}>
        <div className={styles.top}>
          <div className={styles.profileSection}>
            {photo ?? (
              <AdminPhotoUpload
                userId={user.id}
                currentImage={profileImage}
                userName={user.name}
                defaultImage={DefaultProfileImg}
              />
            )}
            <div className={styles.profileInfo}>
              <h1 className={`${styles.heading} h2`}>
                {user.name || "Unnamed User"}
              </h1>
              <div className={styles.badgesRow}>
                {roles.map((role) => (
                  <span
                    key={role}
                    className={`badge ${
                      role === "ADMIN"
                        ? "badge_accent"
                        : role === "DRIVER" || role === "CORPORATE"
                          ? "badge_good"
                          : "badge_neutral"
                    }`}
                  >
                    {role}
                  </span>
                ))}
                {user.corporateContacts.map((cc) => (
                  <Link
                    key={cc.corporateAccount.id}
                    href={`/admin/corporate/${cc.corporateAccount.id}`}
                    className='backBtn'
                    style={{ marginTop: "1rem" }}
                  >
                    {cc.corporateAccount.name}
                    <Arrow style={{ transform: "rotate(90deg)" }} />
                  </Link>
                ))}
                {extraBadges}
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}

export function PersonCards({
  data,
  showPayment = true,
  showCorporate = true,
}: {
  data: PersonDetail;
  /** Payment on File (not on the driver page: drivers don't pay). */
  showPayment?: boolean;
  /** Corporate access under Manage Roles (not on the driver page). */
  showCorporate?: boolean;
}) {
  const {
    user,
    roles,
    isDriver,
    stripePublishableKey,
    initialCards,
    corporateAccounts,
    companyTz,
  } = data;
  return (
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
            <span className={styles.infoLabel}>Email Verified</span>
            <span
              className={`badge ${user.emailVerified ? "badge_good" : "badge_neutral"}`}
            >
              {user.emailVerified ? "Yes" : "No"}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.infoLabel}>Joined</span>
            <span className={styles.infoValue}>
              {tz.formatDateTime(user.createdAt, companyTz)}
            </span>
          </div>
          <div className={styles.infoRow}>
            <span className={styles.infoLabel}>User ID</span>
            <span className={`${styles.infoValue} ${styles.mono}`}>
              {user.id}
            </span>
          </div>

          {/* Editable name + phone */}
          <EditUserProfileForm
            userId={user.id}
            initialName={user.name ?? null}
            initialPhone={(user as any).phone ?? null}
          />
        </div>
      </div>

      {/* Statistics */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className='cardTitle h4'>Statistics</h2>
        </div>
        <div className={styles.cardBody}>
          <div className={styles.statsGrid}>
            <div className={styles.statBox}>
              <div className={styles.statValue}>{user._count.bookings}</div>
              <div className={styles.statLabel}>Bookings</div>
            </div>
            {isDriver && (
              <div className={styles.statBox}>
                <div className={styles.statValue}>
                  {user._count.driverAssignments}
                </div>
                <div className={styles.statLabel}>Trips Completed</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Manage Roles */}
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h2 className='cardTitle h4'>Manage Roles</h2>
        </div>
        <div className={styles.cardBody}>
          <RoleCheckboxForm
            userId={user.id}
            initialRoles={roles.filter((r): r is "USER" | "ADMIN" | "DRIVER" =>
              ["USER", "ADMIN", "DRIVER"].includes(r),
            )}
          />
          {showCorporate ? (
            <CorporateAccessForm
              userId={user.id}
              links={user.corporateContacts.map((cc) => ({
                accountId: cc.corporateAccount.id,
                name: cc.corporateAccount.name,
                role: cc.role,
              }))}
              accounts={corporateAccounts}
            />
          ) : null}
        </div>
      </div>

      {/* Saved Payment Method */}
      {showPayment ? (
        <div className={`${styles.card} ${styles.fullWidth}`}>
          <div className={styles.cardHeader}>
            <h2 className='cardTitle h4'>Payment on File</h2>
          </div>
          <div className={styles.cardBody}>
            <DirtyFormProvider>
              <AdminSaveCardForUser
                userId={user.id}
                stripePublishableKey={stripePublishableKey ?? ""}
                initialCards={initialCards}
              />
            </DirtyFormProvider>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function PersonRecent({ data }: { data: PersonDetail }) {
  const { user, isDriver, recentBookings, recentAssignments, companyTz } = data;
  const now = new Date();
  return (
    <>
      {recentBookings.length > 0 && (
        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className='h4'>Recent Bookings</h2>
            <p className='miniNote'>Bookings made by this user as a customer</p>
          </div>
          <div className={styles.tableCard}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead className={styles.thead}>
                  <tr className={styles.trHead}>
                    <th className={styles.th}>Pickup</th>
                    <th className={styles.th}>Status</th>
                    <th className={styles.th}>Service</th>
                    <th className={styles.th}>Route</th>
                    <th className={`${styles.th} ${styles.thRight}`}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {recentBookings.map((b) => {
                    const href = `/admin/bookings/${b.id}`;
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
                            aria-label='Open booking'
                            style={{
                              position: "absolute",
                              inset: 0,
                              zIndex: 5,
                            }}
                          />
                          <Link href={href} className={styles.rowLink}>
                            {tz.formatDate(b.pickupAt, companyTz)}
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
                          <StatusTip status={b.status}>
                            <span
                              className={`badge badge_${tz.badgeTone(b.status)}`}
                            >
                              {tz.statusLabel(b.status)}
                            </span>
                          </StatusTip>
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
                              {b.pickupAddress?.slice(0, 30)}...
                            </div>
                            <div className={styles.cellSub}>
                              → {b.dropoffAddress?.slice(0, 30)}...
                            </div>
                          </div>
                        </td>
                        <td
                          className={`${styles.td} ${styles.tdRight}`}
                          data-label='Total'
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
                          {tz.formatMoneyShort(b.totalCents ?? 0)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          <div className={styles.actionsRow}>
            <Button
              href={`/admin/bookings?q=${encodeURIComponent(user.email)}`}
              text='View All Bookings'
              btnType='black'
              arrow
            />
          </div>
        </div>
      )}

      {isDriver && recentAssignments.length > 0 && (
        <div className={styles.section}>
          <div className={styles.sectionHeader}>
            <h2 className='h4'>Recent Assignments</h2>
            <p className='miniNote'>Trips assigned to this driver</p>
          </div>
          <div className={styles.tableCard}>
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead className={styles.thead}>
                  <tr className={styles.trHead}>
                    <th className={styles.th}>Pickup</th>
                    <th className={styles.th}>Status</th>
                    <th className={styles.th}>Customer</th>
                    <th className={styles.th}>Service</th>
                    <th className={`${styles.th} ${styles.thRight}`}>
                      Driver Pay
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recentAssignments.map((a) => {
                    const b = a.booking;
                    const href = `/admin/bookings/${b.id}`;
                    const customerName =
                      b.user?.name?.trim() ||
                      b.guestName?.trim() ||
                      b.user?.email ||
                      b.guestEmail ||
                      "Guest";
                    return (
                      <tr key={a.id} className={styles.tr}>
                        <td
                          className={styles.td}
                          data-label='Pickup'
                          style={{ position: "relative" }}
                        >
                          <Link
                            href={href}
                            className={styles.rowStretchedLink}
                            aria-label='Open booking'
                            style={{
                              position: "absolute",
                              inset: 0,
                              zIndex: 5,
                            }}
                          />
                          <Link href={href} className={styles.rowLink}>
                            {tz.formatDate(b.pickupAt, companyTz)}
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
                          <StatusTip status={b.status}>
                            <span
                              className={`badge badge_${tz.badgeTone(b.status)}`}
                            >
                              {tz.statusLabel(b.status)}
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
                          className={`${styles.td} ${styles.tdRight}`}
                          data-label='Driver Pay'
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
                          {a.driverPaymentCents
                            ? tz.formatMoneyShort(a.driverPaymentCents)
                            : "—"}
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
    </>
  );
}
