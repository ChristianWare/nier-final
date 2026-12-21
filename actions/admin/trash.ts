// actions/admin/trash.ts
"use server";

/**
 * The Trash page's actions. Keys say what each row is: "b:<id>" a booking
 * (Booking.deletedAt), "t:<id>" anything else (a TrashItem, see lib/trash).
 */
import { restoreItems, purgeItems } from "@/lib/trash/trash";
import { restoreBookings, deleteBookingsForever } from "./bookingTrash";

function split(keys: string[]) {
  const clean = (Array.isArray(keys) ? keys : [])
    .filter((k): k is string => typeof k === "string")
    .slice(0, 500);
  return {
    bookings: clean.filter((k) => k.startsWith("b:")).map((k) => k.slice(2)),
    items: clean.filter((k) => k.startsWith("t:")).map((k) => k.slice(2)),
  };
}

export type TrashActionResult = { count: number; errors: string[] };

export async function restoreFromTrash(
  keys: string[],
): Promise<TrashActionResult> {
  const { bookings, items } = split(keys);
  let count = 0;
  const errors: string[] = [];
  if (bookings.length) {
    const r = await restoreBookings(bookings);
    if (r.ok) count += r.count ?? bookings.length;
    else errors.push(r.error ?? "Couldn't restore the bookings.");
  }
  if (items.length) {
    const r = await restoreItems(items);
    count += r.restored;
    errors.push(...r.errors);
  }
  return { count, errors };
}

export async function deleteFromTrashForever(
  keys: string[],
): Promise<TrashActionResult> {
  const { bookings, items } = split(keys);
  let count = 0;
  const errors: string[] = [];
  if (bookings.length) {
    const r = await deleteBookingsForever(bookings);
    if (r.ok) count += r.count ?? bookings.length;
    else errors.push(r.error ?? "Couldn't delete the bookings.");
  }
  if (items.length) {
    const r = await purgeItems(items);
    if (r.error) errors.push(r.error);
    else count += r.count;
  }
  return { count, errors };
}
