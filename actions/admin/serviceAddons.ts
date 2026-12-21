"use server";

// Admin → Services → a service → Add-ons: save the service's add-ons (Meet &
// Greet, child seats…) and its extra-stop price. Rides already booked keep
// the add-ons and prices they were booked with.

import { revalidatePath } from "next/cache";
import type { AddonType } from "@prisma/client";
import { db } from "@/lib/db";
import { getAdminUserId } from "@/lib/sessionUser";

export type ServiceAddonInput = {
  type: AddonType;
  label: string;
  description?: string | null;
  priceCents: number;
  perItem?: boolean;
  maxQuantity?: number;
  toDriver?: boolean;
  active?: boolean;
};

const TYPES: AddonType[] = [
  "MEET_GREET",
  "CHILD_SEAT",
  "EXTRA_STOP",
  "WHEELCHAIR",
  "OTHER",
];

export async function saveServiceAddons(
  serviceTypeId: string,
  rows: ServiceAddonInput[],
): Promise<{ ok: true } | { ok: false; error: string }> {
  const adminId = await getAdminUserId();
  if (!adminId) return { ok: false, error: "Unauthorized" };

  const service = await db.serviceType.findUnique({
    where: { id: serviceTypeId },
    select: { id: true, slug: true },
  });
  if (!service) return { ok: false, error: "Service not found." };

  if (!Array.isArray(rows) || rows.length > 30) {
    return { ok: false, error: "Too many add-ons." };
  }

  const clean = [];
  let stops = 0;
  for (const [i, r] of rows.entries()) {
    const n = i + 1;
    const type = TYPES.includes(r.type) ? r.type : "OTHER";
    const label = String(r.label ?? "")
      .trim()
      .slice(0, 60);
    if (!label) return { ok: false, error: `Add-on ${n}: give it a name.` };
    const priceCents = Math.round(Number(r.priceCents));
    if (!Number.isFinite(priceCents) || priceCents < 0 || priceCents > 1000000)
      return {
        ok: false,
        error: `${label}: enter a price from $0 to $10,000.`,
      };
    if (type === "EXTRA_STOP") stops += 1;
    const perItem = type === "EXTRA_STOP" ? true : Boolean(r.perItem);
    const maxQuantity = perItem
      ? Math.min(20, Math.max(1, Math.floor(Number(r.maxQuantity) || 1)))
      : 1;
    clean.push({
      serviceTypeId,
      type,
      label,
      description:
        type === "EXTRA_STOP"
          ? null
          : String(r.description ?? "")
              .trim()
              .slice(0, 200) || null,
      priceCents,
      perItem,
      maxQuantity,
      // A stop's price counts toward the driver's percentage, like the ride.
      toDriver: type === "EXTRA_STOP" ? false : Boolean(r.toDriver),
      active: r.active !== false,
      sortOrder: i,
    });
  }
  if (stops > 1) {
    return { ok: false, error: "A service has one extra-stop price." };
  }

  await db.$transaction([
    db.serviceAddon.deleteMany({ where: { serviceTypeId } }),
    ...(clean.length > 0 ? [db.serviceAddon.createMany({ data: clean })] : []),
  ]);

  revalidatePath(`/admin/services/${serviceTypeId}`);
  revalidatePath("/book");
  revalidatePath("/admin/bookings/new");
  revalidatePath("/corporate/bookings/new");
  return { ok: true };
}
