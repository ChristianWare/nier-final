"use server";

import { moveToTrash } from "@/lib/trash/trash";
import { db } from "@/lib/db";
import { revalidatePath } from "next/cache";
import { getAdminUserId } from "@/lib/sessionUser";

export async function deleteUser(userId: string) {
  try {
    // Admins only.
    if (!(await getAdminUserId())) {
      return { ok: false, error: "Unauthorized" };
    }

    if (!userId || typeof userId !== "string") {
      return { ok: false, error: "Invalid user ID" };
    }

    // Check if user exists
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        roles: true,
        _count: {
          select: {
            bookings: true,
            driverAssignments: true,
          },
        },
      },
    });

    if (!user) {
      return { ok: false, error: "User not found" };
    }

    // Prevent deleting users with active bookings or assignments
    // You can adjust this logic based on your business rules
    if (user._count.bookings > 0) {
      return {
        ok: false,
        error: `Cannot delete user with ${user._count.bookings} booking(s). Please reassign or delete their bookings first.`,
      };
    }

    if (user._count.driverAssignments > 0) {
      return {
        ok: false,
        error: `Cannot delete driver with ${user._count.driverAssignments} assignment(s). Please reassign their trips first.`,
      };
    }

    // Into the Trash (restorable for 30 days): the user and their profile,
    // settings and sign-in links (see lib/trash).
    const trashed = await moveToTrash("person", userId);
    if (!trashed.ok) return { ok: false, error: trashed.error };

    revalidatePath("/admin/users");
    revalidatePath("/admin/drivers");

    return { ok: true };
  } catch (error) {
    console.error("deleteUser error:", error);
    return { ok: false, error: "Failed to delete user. Please try again." };
  }
}
