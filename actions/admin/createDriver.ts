// actions/admin/createDriver.ts
"use server";

/**
 * Admin adds a driver: name, email, phone and a headshot, all required,
 * plus optional pay settings. No password is set: the driver signs in with
 * Google (same email) or sets one through "Forgot password". Once added, the
 * admins get a "New driver added" email and the driver a welcome email,
 * both with the headshot (lib/email/sendNewDriverEmails).
 */

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { cloudinary, CLIENT_SLUG } from "@/lib/cloudinary";
import { getAdminUserId } from "@/lib/sessionUser";
import { sendNewDriverEmails } from "@/lib/email/sendNewDriverEmails";

type Result = { ok: true; id: string } | { ok: false; error: string };

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
// The form shrinks the photo before sending; this is the server's cap.
const PHOTO_MAX_BYTES = 900 * 1024;

const Schema = z.object({
  name: z
    .string()
    .min(2, "Enter the driver's full name.")
    .max(80, "Names can be up to 80 characters."),
  email: z.string().email("Enter a valid email address."),
  // 10 digits (a leading US 1 is dropped), saved as (602) 555-5555
  phone: z
    .string()
    .transform((v) => {
      const d = v.replace(/\D/g, "");
      return d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
    })
    .refine((d) => d.length === 10, "Enter a 10-digit phone number.")
    .transform((d) => `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`),
});

export async function adminCreateDriver(formData: FormData): Promise<Result> {
  const adminId = await getAdminUserId();
  if (!adminId) return { ok: false, error: "Unauthorized" };

  const parsed = Schema.safeParse({
    name: String(formData.get("name") ?? "").trim(),
    email: String(formData.get("email") ?? "")
      .trim()
      .toLowerCase(),
    phone: String(formData.get("phone") ?? "").trim(),
  });
  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Please check the form.",
    };
  }
  const { name, email, phone } = parsed.data;

  const photo = formData.get("photo");
  if (!(photo instanceof File) || photo.size === 0) {
    return { ok: false, error: "Add a headshot of the driver." };
  }
  if (!PHOTO_TYPES.includes(photo.type)) {
    return { ok: false, error: "The headshot must be a JPG, PNG or WebP." };
  }
  if (photo.size > PHOTO_MAX_BYTES) {
    return { ok: false, error: "That photo is too large. Try another one." };
  }

  let payPercent: number | null = null;
  const payRaw = String(formData.get("payPercent") ?? "")
    .trim()
    .replace(/%$/, "");
  if (payRaw) {
    const n = Number(payRaw);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      return {
        ok: false,
        error: "Pay rate must be a percentage from 0 to 100.",
      };
    }
    payPercent = Math.round(n * 100) / 100;
  }
  const paidPerRide = formData.get("paidPerRide") === "on";

  const taken = await db.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" } },
    select: { id: true },
  });
  if (taken) {
    return {
      ok: false,
      error:
        "That email already has an account. Give it the Driver role on the Users page instead.",
    };
  }

  // The driver first, then the photo (it's named after their id). If the
  // photo upload fails, the driver is removed again so nothing is half made.
  const user = await db.user.create({
    data: {
      name,
      email,
      phone,
      emailVerified: new Date(),
      roles: ["USER", "DRIVER"],
      driverProfile: { create: { payPercent, paidPerRide } },
    },
    select: { id: true },
  });

  let imageUrl: string;
  try {
    const buffer = Buffer.from(await photo.arrayBuffer());
    const result = await cloudinary.uploader.upload(
      `data:${photo.type};base64,${buffer.toString("base64")}`,
      {
        folder: `clients/${CLIENT_SLUG}/drivers`,
        public_id: `driver-${user.id}`,
        overwrite: true,
        transformation: [
          {
            width: 400,
            height: 400,
            crop: "fill",
            gravity: "face",
            quality: "auto",
            format: "jpg",
          },
        ],
      },
    );
    imageUrl = result.secure_url;
    await db.user.update({
      where: { id: user.id },
      data: { image: imageUrl },
    });
  } catch (err) {
    console.error("adminCreateDriver photo upload failed:", err);
    await db.user.delete({ where: { id: user.id } }).catch(() => {});
    return {
      ok: false,
      error:
        "The headshot couldn't be uploaded, so the driver wasn't added. Try again.",
    };
  }

  const admin = await db.user.findUnique({
    where: { id: adminId },
    select: { name: true, email: true },
  });
  try {
    await sendNewDriverEmails(
      { id: user.id, name, email, phone, imageUrl, payPercent, paidPerRide },
      admin?.name?.trim() || admin?.email || null,
    );
  } catch (err) {
    console.error("adminCreateDriver emails failed:", err);
  }

  revalidatePath("/admin/drivers");
  revalidatePath("/admin/users");
  return { ok: true, id: user.id };
}
