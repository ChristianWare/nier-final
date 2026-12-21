import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import * as tz from "@/lib/timezone";
import { getCompanySettings } from "../../../../../actions/admin/companySettings";
import { TRASH_RETENTION_DAYS } from "@/lib/booking/trashRetention";
import TrashItemBanner from "./TrashItemBanner";
import styles from "./TrashItemPage.module.css";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DAY_MS = 24 * 60 * 60 * 1000;

type Part = { model: string; rows: Record<string, unknown>[] };

/** A user or driver in the Trash: what was saved, and Restore / Delete
 *  forever (like a trashed booking's page). */
export default async function TrashItemPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const item = await db.trashItem.findUnique({ where: { id } });
  if (!item || (item.kind !== "user" && item.kind !== "driver")) notFound();

  const { timezone } = await getCompanySettings();
  const parts = ((item.data as { parts?: Part[] } | null)?.parts ??
    []) as Part[];
  const rowsOf = (model: string) =>
    parts.find((p) => p.model === model)?.rows ?? [];
  const user = (rowsOf("user")[0] ?? {}) as Record<string, any>;
  const driver = (rowsOf("driverProfile")[0] ?? null) as Record<
    string,
    any
  > | null;
  const signIns = rowsOf("account").map((a) => String(a.provider ?? ""));
  const corporateLinks = rowsOf("corporateContact").length;

  const deleter = item.deletedById
    ? await db.user.findUnique({
        where: { id: item.deletedById },
        select: { name: true, email: true },
      })
    : null;

  const daysLeft = Math.max(
    0,
    Math.ceil(
      (item.deletedAt.getTime() + TRASH_RETENTION_DAYS * DAY_MS - Date.now()) /
        DAY_MS,
    ),
  );

  const isDriver = item.kind === "driver";
  const name = (user.name as string | undefined)?.trim() || item.label;
  const date = (v: unknown) =>
    typeof v === "string" && v
      ? tz.formatDateTime(new Date(v), timezone)
      : null;
  const day = (v: unknown) =>
    typeof v === "string" && v
      ? new Intl.DateTimeFormat("en-US", {
          // Date-only fields are saved as that day at noon UTC.
          timeZone: "UTC",
          month: "short",
          day: "numeric",
          year: "numeric",
        }).format(new Date(v))
      : null;
  const roles = Array.isArray(user.roles)
    ? (user.roles as string[])
        .map((r) => r.charAt(0) + r.slice(1).toLowerCase())
        .join(", ")
    : null;
  const signInLabel = [
    user.password ? "Email & password" : null,
    ...signIns.map((p) => (p === "google" ? "Google" : p)),
  ]
    .filter(Boolean)
    .join(", ");

  const details: [string, string | null][] = [
    ["Name", (user.name as string) ?? null],
    ["Email", (user.email as string) ?? null],
    ["Phone", (user.phone as string) ?? null],
    ["Roles", roles],
    ["Signs in with", signInLabel || null],
    ["Joined", date(user.createdAt)],
    [
      "Corporate accounts",
      corporateLinks ? `Linked to ${corporateLinks}` : null,
    ],
  ];
  const driverDetails: [string, string | null][] = driver
    ? [
        ["Status", driver.active === false ? "Inactive" : "Active"],
        [
          "Pay",
          driver.paidPerRide === false
            ? "Not paid per ride"
            : typeof driver.payPercent === "number"
              ? `${driver.payPercent}% of each ride`
              : "No pay rate set",
        ],
        ["Legal name", (driver.legalName as string) ?? null],
        ["Mailing address", (driver.mailingAddress as string) ?? null],
        ["W-9 received", day(driver.w9ReceivedAt)],
        ["License number", (driver.licenseNumber as string) ?? null],
        ["License expires", day(driver.licenseExpiresAt)],
        ["Permit expires", day(driver.permitExpiresAt)],
        ["Insurance expires", day(driver.insuranceExpiresAt)],
        ["Background check", day(driver.backgroundCheckAt)],
        ["Notes", (driver.notes as string) ?? null],
      ]
    : [];

  const list = (rows: [string, string | null][]) => (
    <dl className={styles.list}>
      {rows
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k} className={styles.row}>
            <dt className={styles.key}>{k}</dt>
            <dd className={styles.value}>{v}</dd>
          </div>
        ))}
    </dl>
  );

  return (
    <section className={styles.container}>
      <TrashItemBanner
        itemId={item.id}
        kindWord={isDriver ? "driver" : "user"}
        name={name}
        deletedLabel={tz.formatDateTime(item.deletedAt, timezone)}
        deletedBy={deleter ? deleter.name?.trim() || deleter.email : null}
        daysLeft={daysLeft}
        restoredHref={`/admin/${isDriver ? "drivers" : "users"}/${item.entityId}`}
      />

      <header className='header'>
        <h1 className='heading h2'>{name}</h1>
      </header>

      <div className={styles.card}>
        <div className='cardTitle h5'>Saved details</div>
        {list(details)}
      </div>

      {driver ? (
        <div className={styles.card}>
          <div className='cardTitle h5'>Driver profile</div>
          {list(driverDetails)}
        </div>
      ) : null}
    </section>
  );
}
