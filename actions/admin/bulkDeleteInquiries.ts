/* eslint-disable @typescript-eslint/no-explicit-any */
"use server";

import { moveToTrash } from "@/lib/trash/trash";
import { revalidatePath } from "next/cache";
import { auth } from "../../auth";

export async function bulkDeleteInquiries(inquiryIds: string[]): Promise<{
  ok: boolean;
  deletedCount?: number;
  error?: string;
}> {
  try {
    const session = await auth();

    const u: any = session?.user ?? null;
    const roles: string[] = Array.isArray(u?.roles)
      ? u.roles
      : typeof u?.role === "string"
        ? [u.role]
        : [];

    if (!roles.includes("ADMIN")) {
      return { ok: false, error: "Unauthorized." };
    }

    const ids = inquiryIds.map((id) => String(id || "").trim()).filter(Boolean);

    if (ids.length === 0)
      return { ok: false, error: "No inquiry IDs provided." };

    // Each one into the Trash (restorable for 30 days).
    let deletedCount = 0;
    for (const id of ids) {
      const trashed = await moveToTrash("corporateInquiry", id);
      if (trashed.ok) deletedCount++;
    }

    revalidatePath("/admin/corporate/inquiries");

    return { ok: true, deletedCount };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "Bulk delete failed." };
  }
}
