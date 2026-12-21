"use server";

// Dashboard → Incomplete Rides: mark several rides complete at once. Each
// ride goes through the same steps as its own "Mark complete" button
// (driver pay and tips filled in, the admin notification, the corporate
// invoice), one after another.

import { revalidatePath } from "next/cache";
import { getAdminUserId } from "@/lib/sessionUser";
import { updateBookingStatus } from "./bookings";

export async function markRidesComplete(
  bookingIds: string[],
): Promise<{ done: string[]; errors: string[] }> {
  const adminId = await getAdminUserId();
  if (!adminId) return { done: [], errors: ["Unauthorized"] };

  const ids = [...new Set(bookingIds.filter(Boolean))].slice(0, 500);
  const done: string[] = [];
  const errors: string[] = [];
  for (const id of ids) {
    const fd = new FormData();
    fd.append("bookingId", id);
    fd.append("status", "COMPLETED");
    try {
      const res = await updateBookingStatus(fd);
      if (res && "error" in res && res.error) {
        errors.push(`#${id.slice(0, 8).toUpperCase()}: ${res.error}`);
      } else {
        done.push(id);
      }
    } catch {
      errors.push(
        `#${id.slice(0, 8).toUpperCase()}: couldn't be marked complete.`,
      );
    }
  }
  revalidatePath("/admin");
  return { done, errors };
}
