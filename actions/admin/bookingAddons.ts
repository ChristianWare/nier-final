"use server";

// Booking page → Add-ons: waive an add-on on this ride (it stays listed but
// costs $0) or charge it again. Only before the ride is paid; after that,
// change the price on the Pricing step, which handles balances and refunds.

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getAdminUserId } from "@/lib/sessionUser";
import { addonLineLabel } from "@/lib/booking/addons";

const PAID = ["PAID", "PARTIALLY_PAID", "PARTIALLY_REFUNDED", "REFUNDED"];

export async function setBookingAddonWaived(
  bookingAddonId: string,
  waived: boolean,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const adminId = await getAdminUserId();
  if (!adminId) return { ok: false, error: "Unauthorized" };

  const addon = await db.bookingAddon.findUnique({
    where: { id: bookingAddonId },
    include: {
      booking: {
        select: {
          id: true,
          status: true,
          subtotalCents: true,
          totalCents: true,
          tripGroupId: true,
          payment: { select: { id: true, status: true } },
          tripGroup: { select: { paymentStatus: true } },
        },
      },
    },
  });
  if (!addon) return { ok: false, error: "Add-on not found." };
  const b = addon.booking;
  if (addon.waived === waived) return { ok: true };

  if (
    PAID.includes(b.payment?.status ?? "") ||
    PAID.includes(b.tripGroup?.paymentStatus ?? "")
  ) {
    return {
      ok: false,
      error:
        "This ride is already paid. Change its price on the Pricing step instead.",
    };
  }
  if (["COMPLETED", "CANCELLED", "REFUNDED"].includes(b.status)) {
    return { ok: false, error: "This ride is over, so its price is final." };
  }

  const fullCents = addon.unitPriceCents * addon.quantity;
  const delta = waived ? -fullCents : fullCents;
  const newSubtotal = Math.max(0, b.subtotalCents + delta);
  const newTotal = Math.max(0, b.totalCents + delta);
  const label = addonLineLabel(addon);

  await db.$transaction([
    db.bookingAddon.update({
      where: { id: addon.id },
      data: { waived, totalPriceCents: waived ? 0 : fullCents },
    }),
    db.booking.update({
      where: { id: b.id },
      data: { subtotalCents: newSubtotal, totalCents: newTotal },
    }),
    ...(b.tripGroupId
      ? [
          db.tripGroup.update({
            where: { id: b.tripGroupId },
            data: { totalCents: { increment: delta } },
          }),
        ]
      : []),
    ...(b.payment
      ? [
          db.payment.update({
            where: { id: b.payment.id },
            data: { amountTotalCents: newTotal },
          }),
        ]
      : []),
    db.bookingStatusEvent.create({
      data: {
        bookingId: b.id,
        status: b.status,
        eventType: "PRICE_ADJUSTED",
        metadata: {
          oldSubtotalCents: b.subtotalCents,
          newSubtotalCents: newSubtotal,
          oldTotalCents: b.totalCents,
          newTotalCents: newTotal,
          note: waived ? `${label} waived` : `${label} charged again`,
        },
        createdById: adminId,
      },
    }),
  ]);

  revalidatePath(`/admin/bookings/${b.id}`);
  return { ok: true };
}
