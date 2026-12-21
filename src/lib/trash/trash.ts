/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * The Trash for everything except bookings (which keep Booking.deletedAt).
 *
 * Moving something to the Trash saves a copy of its row and of the rows that
 * belong to it (a driver's profile, an invoice's line items...) in a
 * TrashItem, then deletes them. Restoring puts the same rows back, with the
 * same ids, so links to them work again. The nightly cleanup
 * (api/cron/purge-trash) drops TrashItems after TRASH_RETENTION_DAYS.
 *
 * Not brought back on restore: sign-in sessions and push subscriptions
 * (the person signs in again), and "made by" links that other records had
 * to a deleted admin (those were cleared when the person was deleted).
 */
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { getAdminUserId } from "@/lib/sessionUser";
import { TRASH_KINDS, type ItemKind } from "./kinds";

/** A transaction on the site's (extended) client. */
type Tx = Parameters<
  Extract<Parameters<typeof db.$transaction>[0], (...args: any[]) => any>
>[0];

type Part = { model: string; rows: any[] };
type Link =
  | { type: "serviceAirports"; serviceId: string; airportIds: string[] }
  | { type: "airportServices"; airportId: string; serviceIds: string[] }
  | { type: "categoryUnits"; categoryId: string; unitIds: string[] };
type Snapshot = { parts: Part[]; links?: Link[] };

type Built =
  | { error: string }
  | {
      kind: ItemKind;
      label: string;
      detail: string | null;
      snapshot: Snapshot;
      remove: (tx: Tx) => Promise<unknown>;
    };

export type TrashResult = { ok: true } | { ok: false; error: string };

/** Plain JSON rows: dates as ISO strings, decimals as strings, and no null
 *  values (createMany wants Json columns left out rather than null). */
function plain(rows: any[]): any[] {
  return (JSON.parse(JSON.stringify(rows)) as any[]).map((r) =>
    Object.fromEntries(Object.entries(r).filter(([, v]) => v !== null)),
  );
}

const one = (row: any | null | undefined) => (row ? plain([row]) : []);

const PATHS: Record<ItemKind, string[]> = {
  user: ["/admin/users"],
  driver: ["/admin/users", "/admin/drivers"],
  corporateAccount: ["/admin/corporate"],
  corporateInquiry: ["/admin/corporate/inquiries", "/admin/corporate"],
  invoice: ["/admin/invoices"],
  discountCode: ["/admin/discount-codes"],
  service: ["/admin/services"],
  vehicleCategory: ["/admin/vehicle-categories", "/admin/vehicles"],
  vehicle: ["/admin/vehicles"],
  airport: ["/admin/airports", "/admin/services"],
};

function refresh(kind: ItemKind, id?: string) {
  revalidatePath("/admin/trash");
  revalidatePath("/admin");
  for (const p of PATHS[kind]) {
    revalidatePath(p);
    if (id) revalidatePath(`${p}/${id}`);
  }
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/* ─────────────── What each kind saves, and when it can't go ─────────────── */

async function buildPerson(id: string, adminId: string): Promise<Built> {
  if (id === adminId) return { error: "You can't delete your own account." };
  const user = await db.user.findUnique({
    where: { id },
    include: {
      _count: { select: { bookings: true, driverAssignments: true } },
    },
  });
  if (!user) return { error: "User not found." };
  if (user._count.bookings > 0) {
    return {
      error: `Can't delete someone with ${plural(user._count.bookings, "booking")}. Reassign or delete their bookings first.`,
    };
  }
  if (user._count.driverAssignments > 0) {
    return {
      error: `Can't delete a driver with ${plural(user._count.driverAssignments, "assigned ride")}. Reassign their rides first.`,
    };
  }
  const { _count, ...row } = user as any;
  void _count;
  const [
    accounts,
    driverProfile,
    adminSettings,
    driverSettings,
    push,
    contacts,
  ] = await Promise.all([
    db.account.findMany({ where: { userId: id } }),
    db.driverProfile.findUnique({ where: { userId: id } }),
    db.adminNotificationSettings.findUnique({ where: { userId: id } }),
    db.driverNotificationSettings.findUnique({ where: { userId: id } }),
    db.userPushPreferences.findUnique({ where: { userId: id } }),
    db.corporateContact.findMany({ where: { userId: id } }),
  ]);
  const isDriver = (user.roles ?? []).includes("DRIVER");
  return {
    kind: isDriver ? "driver" : "user",
    label: user.name?.trim() || user.email,
    detail: [user.email, (user.roles ?? []).join(", ").toLowerCase()]
      .filter(Boolean)
      .join(" · "),
    snapshot: {
      parts: [
        { model: "user", rows: plain([row]) },
        { model: "account", rows: plain(accounts) },
        { model: "driverProfile", rows: one(driverProfile) },
        { model: "adminNotificationSettings", rows: one(adminSettings) },
        { model: "driverNotificationSettings", rows: one(driverSettings) },
        { model: "userPushPreferences", rows: one(push) },
        { model: "corporateContact", rows: plain(contacts) },
      ],
    },
    remove: (tx) => tx.user.delete({ where: { id } }),
  };
}

async function buildCorporateAccount(id: string): Promise<Built> {
  const acct = await db.corporateAccount.findUnique({
    where: { id },
    include: {
      _count: { select: { bookings: true, invoices: true, tripGroups: true } },
    },
  });
  if (!acct) return { error: "Corporate account not found." };
  const c = acct._count;
  if (c.bookings > 0 || c.invoices > 0 || c.tripGroups > 0) {
    const what = [
      c.bookings ? plural(c.bookings, "booking") : "",
      c.invoices ? plural(c.invoices, "invoice") : "",
      c.tripGroups ? plural(c.tripGroups, "trip") : "",
    ]
      .filter(Boolean)
      .join(", ");
    return {
      error: `This account has ${what}, so it can't be deleted. Close it instead.`,
    };
  }
  const { _count, ...row } = acct as any;
  void _count;
  const [contacts, passengers] = await Promise.all([
    db.corporateContact.findMany({ where: { corporateAccountId: id } }),
    db.corporatePassenger.findMany({ where: { corporateAccountId: id } }),
  ]);
  return {
    kind: "corporateAccount",
    label: acct.name,
    detail: acct.billingEmail,
    snapshot: {
      parts: [
        { model: "corporateAccount", rows: plain([row]) },
        { model: "corporateContact", rows: plain(contacts) },
        { model: "corporatePassenger", rows: plain(passengers) },
      ],
    },
    remove: (tx) => tx.corporateAccount.delete({ where: { id } }),
  };
}

async function buildInquiry(id: string): Promise<Built> {
  const q = await db.corporateInquiry.findUnique({ where: { id } });
  if (!q) return { error: "Inquiry not found." };
  return {
    kind: "corporateInquiry",
    label: q.companyName,
    detail: `${q.contactName} · ${q.email}`,
    snapshot: { parts: [{ model: "corporateInquiry", rows: plain([q]) }] },
    remove: (tx) => tx.corporateInquiry.delete({ where: { id } }),
  };
}

async function buildInvoice(id: string): Promise<Built> {
  const inv = await db.invoice.findUnique({
    where: { id },
    include: {
      lineItems: true,
      events: true,
      user: { select: { name: true, email: true } },
    },
  });
  if (!inv) return { error: "Invoice not found." };
  if (inv.status !== "DRAFT") {
    return { error: "Only draft invoices can be deleted. Void it instead." };
  }
  const { lineItems, events, user, ...row } = inv as any;
  const who =
    user?.name || user?.email || inv.guestName || inv.guestEmail || "";
  return {
    kind: "invoice",
    label: inv.invoiceNumber,
    detail: [who, `$${(inv.totalCents / 100).toFixed(2)}`, "draft"]
      .filter(Boolean)
      .join(" · "),
    snapshot: {
      parts: [
        { model: "invoice", rows: plain([row]) },
        { model: "invoiceLineItem", rows: plain(lineItems) },
        { model: "invoiceEvent", rows: plain(events) },
      ],
    },
    remove: (tx) => tx.invoice.delete({ where: { id } }),
  };
}

async function buildDiscountCode(id: string): Promise<Built> {
  const code = await db.discountCode.findUnique({ where: { id } });
  if (!code) return { error: "Discount code not found." };
  const used = await db.booking.count({ where: { discountCodeId: id } });
  if (used > 0) {
    return { error: "This code has been used, so it can only be turned off." };
  }
  return {
    kind: "discountCode",
    label: code.code,
    detail:
      code.kind === "PERCENT" && code.percentOff != null
        ? `${code.percentOff}% off`
        : code.amountOffCents != null
          ? `$${(code.amountOffCents / 100).toFixed(2)} off`
          : null,
    snapshot: { parts: [{ model: "discountCode", rows: plain([code]) }] },
    remove: (tx) => tx.discountCode.delete({ where: { id } }),
  };
}

async function buildService(id: string): Promise<Built> {
  const svc = await db.serviceType.findUnique({
    where: { id },
    include: {
      fees: true,
      addons: true,
      airports: { select: { id: true } },
    },
  });
  if (!svc) return { error: "Service not found." };
  const bookings = await db.booking.count({ where: { serviceTypeId: id } });
  if (bookings > 0) {
    return {
      error: `This service has ${plural(bookings, "booking")}, so it can't be deleted. Turn it off instead.`,
    };
  }
  const { fees, addons, airports, ...row } = svc as any;
  return {
    kind: "service",
    label: svc.name,
    detail: svc.slug,
    snapshot: {
      parts: [
        { model: "serviceType", rows: plain([row]) },
        { model: "serviceFee", rows: plain(fees) },
        { model: "serviceAddon", rows: plain(addons) },
      ],
      links: [
        {
          type: "serviceAirports",
          serviceId: id,
          airportIds: (airports as { id: string }[]).map((a) => a.id),
        },
      ],
    },
    remove: (tx) => tx.serviceType.delete({ where: { id } }),
  };
}

async function buildVehicleCategory(id: string): Promise<Built> {
  const cat = await db.vehicle.findUnique({
    where: { id },
    include: { units: { select: { id: true } } },
  });
  if (!cat) return { error: "Vehicle category not found." };
  const bookings = await db.booking.count({ where: { vehicleId: id } });
  if (bookings > 0) {
    return {
      error: `Can't delete a category with ${plural(bookings, "booking")}. Reassign or delete those bookings first.`,
    };
  }
  const { units, ...row } = cat as any;
  return {
    kind: "vehicleCategory",
    label: cat.name,
    detail: `Seats ${cat.capacity}`,
    snapshot: {
      parts: [{ model: "vehicle", rows: plain([row]) }],
      links: [
        {
          type: "categoryUnits",
          categoryId: id,
          unitIds: (units as { id: string }[]).map((u) => u.id),
        },
      ],
    },
    remove: (tx) => tx.vehicle.delete({ where: { id } }),
  };
}

async function buildVehicle(id: string): Promise<Built> {
  const unit = await db.vehicleUnit.findUnique({
    where: { id },
    include: { category: { select: { name: true } } },
  });
  if (!unit) return { error: "Vehicle not found." };
  const assigned = await db.assignment.count({ where: { vehicleUnitId: id } });
  if (assigned > 0) {
    return {
      error: `Can't delete a vehicle with ${plural(assigned, "assignment")}. Reassign or remove those assignments first.`,
    };
  }
  const { category, ...row } = unit as any;
  return {
    kind: "vehicle",
    label: unit.name,
    detail: [category?.name, unit.plate].filter(Boolean).join(" · ") || null,
    snapshot: { parts: [{ model: "vehicleUnit", rows: plain([row]) }] },
    remove: (tx) => tx.vehicleUnit.delete({ where: { id } }),
  };
}

async function buildAirport(id: string): Promise<Built> {
  const ap = await db.airport.findUnique({
    where: { id },
    include: { services: { select: { id: true } } },
  });
  if (!ap) return { error: "Airport not found." };
  const { services, ...row } = ap as any;
  return {
    kind: "airport",
    label: `${ap.name} (${ap.iata})`,
    detail: ap.address,
    snapshot: {
      parts: [{ model: "airport", rows: plain([row]) }],
      links: [
        {
          type: "airportServices",
          airportId: id,
          serviceIds: (services as { id: string }[]).map((s) => s.id),
        },
      ],
    },
    remove: (tx) => tx.airport.delete({ where: { id } }),
  };
}

type What =
  | "person"
  | "corporateAccount"
  | "corporateInquiry"
  | "invoice"
  | "discountCode"
  | "service"
  | "vehicleCategory"
  | "vehicle"
  | "airport";

/** Move something to the Trash ("person" = a user or a driver). */
export async function moveToTrash(
  what: What,
  id: string,
): Promise<TrashResult> {
  const adminId = await getAdminUserId();
  if (!adminId) return { ok: false, error: "Unauthorized" };
  if (!id) return { ok: false, error: "Nothing to delete." };

  const built =
    what === "person"
      ? await buildPerson(id, adminId)
      : what === "corporateAccount"
        ? await buildCorporateAccount(id)
        : what === "corporateInquiry"
          ? await buildInquiry(id)
          : what === "invoice"
            ? await buildInvoice(id)
            : what === "discountCode"
              ? await buildDiscountCode(id)
              : what === "service"
                ? await buildService(id)
                : what === "vehicleCategory"
                  ? await buildVehicleCategory(id)
                  : what === "vehicle"
                    ? await buildVehicle(id)
                    : await buildAirport(id);
  if ("error" in built) return { ok: false, error: built.error };

  try {
    await db.$transaction(async (tx) => {
      await built.remove(tx);
      await tx.trashItem.create({
        data: {
          kind: built.kind,
          entityId: id,
          label: built.label,
          detail: built.detail,
          data: built.snapshot as any,
          deletedById: adminId,
        },
      });
    });
  } catch (err) {
    console.error("moveToTrash failed:", err);
    return { ok: false, error: "Couldn't delete it. Try again." };
  }
  refresh(built.kind, id);
  return { ok: true };
}

/* ─────────────── Putting things back ─────────────── */

/** Rows whose link points at something no longer there: clear an optional
 *  link, or leave out a row that needs it. */
async function fixLinks(tx: Tx, part: Part) {
  const exists = async (model: string, id: string) =>
    Boolean(
      await (tx as any)[model].findUnique({
        where: { id },
        select: { id: true },
      }),
    );
  const out: any[] = [];
  for (const row of part.rows) {
    const r = { ...row };
    if (
      part.model === "vehicleUnit" &&
      r.categoryId &&
      !(await exists("vehicle", r.categoryId))
    ) {
      delete r.categoryId;
    }
    if (part.model === "invoice") {
      if (r.userId && !(await exists("user", r.userId))) delete r.userId;
      if (r.createdById && !(await exists("user", r.createdById)))
        delete r.createdById;
    }
    if (
      part.model === "invoiceEvent" &&
      r.createdById &&
      !(await exists("user", r.createdById))
    ) {
      delete r.createdById;
    }
    if (
      part.model === "corporateInquiry" &&
      r.reviewedById &&
      !(await exists("user", r.reviewedById))
    ) {
      delete r.reviewedById;
    }
    if (part.model === "corporateContact") {
      // Both ends must exist (the account or the person may be gone).
      if (!(await exists("user", r.userId))) continue;
      if (!(await exists("corporateAccount", r.corporateAccountId))) continue;
    }
    out.push(r);
  }
  return out;
}

async function putBack(tx: Tx, snap: Snapshot) {
  for (const part of snap.parts) {
    if (!part.rows.length) continue;
    const rows = await fixLinks(tx, part);
    if (rows.length) await (tx as any)[part.model].createMany({ data: rows });
  }
  for (const link of snap.links ?? []) {
    if (link.type === "serviceAirports" && link.airportIds.length) {
      const live = await tx.airport.findMany({
        where: { id: { in: link.airportIds } },
        select: { id: true },
      });
      if (live.length) {
        await tx.serviceType.update({
          where: { id: link.serviceId },
          data: { airports: { connect: live } },
        });
      }
    }
    if (link.type === "airportServices" && link.serviceIds.length) {
      const live = await tx.serviceType.findMany({
        where: { id: { in: link.serviceIds } },
        select: { id: true },
      });
      if (live.length) {
        await tx.airport.update({
          where: { id: link.airportId },
          data: { services: { connect: live } },
        });
      }
    }
    if (link.type === "categoryUnits" && link.unitIds.length) {
      // Only units still without a category (none was picked meanwhile).
      await tx.vehicleUnit.updateMany({
        where: { id: { in: link.unitIds }, categoryId: null },
        data: { categoryId: link.categoryId },
      });
    }
  }
}

/** What has to be unique for each kind (for the "already used" message). */
const UNIQUE_FIELD: Partial<Record<ItemKind, string>> = {
  user: "email",
  driver: "email",
  discountCode: "code",
  airport: "airport code",
  service: "web address (slug)",
  invoice: "invoice number",
};

function restoreError(kind: string, label: string, err: unknown) {
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === "P2002"
  ) {
    const what = UNIQUE_FIELD[kind as ItemKind] ?? "name";
    return `“${label}” can't be restored: its ${what} is now used by something else.`;
  }
  console.error("restore failed:", err);
  return `“${label}” couldn't be restored.`;
}

/** Restore Trash items, newest deleted first (the reverse of how they went
 *  in), so links between them come back too: a vehicle deleted after its
 *  category, a service deleted before its airport... Returns how many came
 *  back and any problems. */
export async function restoreItems(ids: string[]) {
  const adminId = await getAdminUserId();
  if (!adminId) return { restored: 0, errors: ["Unauthorized"] };
  const items = await db.trashItem.findMany({
    where: { id: { in: ids } },
    orderBy: { deletedAt: "desc" },
  });
  let restored = 0;
  const errors: string[] = [];
  for (const item of items) {
    try {
      await db.$transaction(async (tx) => {
        await putBack(tx, item.data as unknown as Snapshot);
        await tx.trashItem.delete({ where: { id: item.id } });
      });
      restored++;
      refresh(item.kind as ItemKind, item.entityId);
    } catch (err) {
      errors.push(restoreError(item.kind, item.label, err));
    }
  }
  return { restored, errors };
}

/** Delete Trash items for good. */
export async function purgeItems(ids: string[]) {
  const adminId = await getAdminUserId();
  if (!adminId) return { count: 0, error: "Unauthorized" };
  const r = await db.trashItem.deleteMany({ where: { id: { in: ids } } });
  revalidatePath("/admin/trash");
  return { count: r.count };
}

export { TRASH_KINDS };
