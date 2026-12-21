// actions/corporate/corporateAdminActions.ts
"use server";

import { moveToTrash } from "@/lib/trash/trash";
import { db } from "@/lib/db";
import { auth } from "../../auth";
import { revalidatePath } from "next/cache";
import {
  CorporateAccountStatus,
  CorporateBillingCycle,
  CorporatePaymentMethod,
  PaymentTerms,
  Role,
} from "@prisma/client";
import {
  generatePasswordSetToken,
  sendCorporateWelcomeEmail,
} from "@/lib/corporateOnboarding";

/* ─────────────────────────────────────────────
   Helpers
   ───────────────────────────────────────────── */

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await db.user.findUnique({
    where: { id: session.user.id },
    select: { id: true, roles: true },
  });
  if (!user?.roles.includes("ADMIN")) return null;
  return user;
}

/* ─────────────────────────────────────────────
   INQUIRY ACTIONS
   ───────────────────────────────────────────── */

export async function updateInquiryStatus(
  inquiryId: string,
  status: "CONTACTED" | "DECLINED",
) {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Not authorized" };

  try {
    await db.corporateInquiry.update({
      where: { id: inquiryId },
      data: {
        status,
        reviewedAt: new Date(),
        reviewedById: admin.id,
      },
    });
    revalidatePath("/admin/corporate/inquiries");
    revalidatePath(`/admin/corporate/inquiries/${inquiryId}`);
    return { ok: true };
  } catch {
    return { ok: false, error: "Failed to update inquiry status." };
  }
}

export async function updateInquiryNotes(inquiryId: string, notes: string) {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Not authorized" };

  try {
    await db.corporateInquiry.update({
      where: { id: inquiryId },
      data: { adminNotes: notes },
    });
    revalidatePath(`/admin/corporate/inquiries/${inquiryId}`);
    return { ok: true };
  } catch {
    return { ok: false, error: "Failed to save notes." };
  }
}

/* ─────────────────────────────────────────────
   APPROVE INQUIRY → CREATE ACCOUNT
   ───────────────────────────────────────────── */

export async function approveInquiryAndCreateAccount(
  inquiryId: string,
  data: {
    billingCycle: CorporateBillingCycle;
    paymentMethod: CorporatePaymentMethod;
    paymentTerms: PaymentTerms;
    discountPercent: number | null;
    monthlyLimitCents: number | null;
    internalNotes?: string;
  },
) {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Not authorized" };

  try {
    const inquiry = await db.corporateInquiry.findUnique({
      where: { id: inquiryId },
    });
    if (!inquiry) return { ok: false, error: "Inquiry not found." };
    if (inquiry.status !== "PENDING" && inquiry.status !== "CONTACTED") {
      return { ok: false, error: "Inquiry already processed." };
    }

    // Wrap everything in a transaction so if any step fails, the whole thing rolls back
    const { account, userId } = await db.$transaction(async (tx) => {
      // ─── 1. Find or create User ───
      let user = await tx.user.findUnique({
        where: { email: inquiry.email },
      });

      if (user) {
        // Add CORPORATE role if not present
        const currentRoles = (user.roles ?? []) as Role[];
        if (!currentRoles.includes("CORPORATE")) {
          await tx.user.update({
            where: { id: user.id },
            data: { roles: [...currentRoles, "CORPORATE"] as Role[] },
          });
        }
      } else {
        user = await tx.user.create({
          data: {
            email: inquiry.email,
            name: inquiry.contactName,
            roles: ["CORPORATE"] as Role[],
          },
        });
      }

      // ─── 2. Create CorporateAccount ───
      const newAccount = await tx.corporateAccount.create({
        data: {
          name: inquiry.companyName,
          billingEmail: inquiry.email,
          billingCycle: data.billingCycle,
          paymentMethod: data.paymentMethod,
          paymentTerms: data.paymentTerms,
          discountPercent: data.discountPercent ?? undefined,
          monthlyLimitCents: data.monthlyLimitCents ?? undefined,
          internalNotes: data.internalNotes ?? undefined,
          status: "ACTIVE",
        },
      });

      // ─── 3. Create CorporateContact linking user → account ───
      await tx.corporateContact.create({
        data: {
          corporateAccountId: newAccount.id,
          userId: user.id,
          phone: inquiry.phone ?? undefined,
          role: "PRIMARY",
        },
      });

      // ─── 4. Add primary contact to the passenger roster ───
      await tx.corporatePassenger.create({
        data: {
          corporateAccountId: newAccount.id,
          name: inquiry.contactName,
          email: inquiry.email,
          phone: inquiry.phone ?? null,
          active: true,
        },
      });

      // ─── 5. Mark inquiry as approved ───
      await tx.corporateInquiry.update({
        where: { id: inquiryId },
        data: {
          status: "APPROVED",
          reviewedAt: new Date(),
          reviewedById: admin.id,
          corporateAccountId: newAccount.id,
        },
      });

      return { account: newAccount, userId: user.id };
    });

    // ─── 6. Generate password-set token & send welcome email ───
    // Done outside the transaction — if the email fails, the account
    // still exists and admin can resend later.
    const token = await generatePasswordSetToken(userId);

    const emailResult = await sendCorporateWelcomeEmail({
      to: inquiry.email,
      contactName: inquiry.contactName,
      companyName: inquiry.companyName,
      billingCycle: data.billingCycle,
      paymentMethod: data.paymentMethod,
      paymentTerms: data.paymentTerms,
      discountPercent: data.discountPercent,
      setPasswordToken: token,
    });

    if (emailResult.error) {
      console.error(
        "[approveInquiry] Welcome email failed:",
        emailResult.error,
      );
    }

    revalidatePath("/admin/corporate");
    revalidatePath("/admin/corporate/inquiries");
    revalidatePath(`/admin/corporate/inquiries/${inquiryId}`);
    return { ok: true, accountId: account.id };
  } catch (err) {
    console.error("approveInquiryAndCreateAccount error:", err);
    return { ok: false, error: "Failed to create account." };
  }
}

/* ─────────────────────────────────────────────
   ACCOUNT ACTIONS
   ───────────────────────────────────────────── */

export async function updateCorporateAccount(
  accountId: string,
  data: {
    name?: string;
    billingEmail?: string;
    billingAddress?: string;
    billingCity?: string;
    billingState?: string;
    billingZip?: string;
    billingCycle?: CorporateBillingCycle;
    paymentMethod?: CorporatePaymentMethod;
    paymentTerms?: PaymentTerms;
    discountPercent?: number | null;
    monthlyLimitCents?: number | null;
    internalNotes?: string;
  },
) {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Not authorized" };

  try {
    await db.corporateAccount.update({
      where: { id: accountId },
      data,
    });
    revalidatePath("/admin/corporate");
    revalidatePath(`/admin/corporate/${accountId}`);
    return { ok: true };
  } catch {
    return { ok: false, error: "Failed to update account." };
  }
}

export async function updateAccountStatus(
  accountId: string,
  status: CorporateAccountStatus,
) {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Not authorized" };

  try {
    await db.corporateAccount.update({
      where: { id: accountId },
      data: { status },
    });
    revalidatePath("/admin/corporate");
    revalidatePath(`/admin/corporate/${accountId}`);
    return { ok: true };
  } catch {
    return { ok: false, error: "Failed to update account status." };
  }
}

/* ─────────────────────────────────────────────
   PASSENGER ACTIONS
   ───────────────────────────────────────────── */

export async function addCorporatePassenger(
  accountId: string,
  data: {
    name: string;
    email?: string;
    phone?: string;
    department?: string;
    employeeId?: string;
  },
) {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Not authorized" };

  try {
    await db.corporatePassenger.create({
      data: {
        corporateAccountId: accountId,
        ...data,
      },
    });
    revalidatePath(`/admin/corporate/${accountId}`);
    return { ok: true };
  } catch {
    return { ok: false, error: "Failed to add passenger." };
  }
}

export async function togglePassengerActive(
  passengerId: string,
  active: boolean,
) {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Not authorized" };

  try {
    const passenger = await db.corporatePassenger.update({
      where: { id: passengerId },
      data: { active },
      select: { corporateAccountId: true },
    });
    revalidatePath(`/admin/corporate/${passenger.corporateAccountId}`);
    return { ok: true };
  } catch {
    return { ok: false, error: "Failed to update passenger." };
  }
}

/* ─────────────────────────────────────────────
   RESEND WELCOME EMAIL
   ───────────────────────────────────────────── */

export async function resendCorporateWelcomeEmail(accountId: string) {
  const admin = await requireAdmin();
  if (!admin) return { ok: false, error: "Not authorized" };

  try {
    const account = await db.corporateAccount.findUnique({
      where: { id: accountId },
      include: {
        contacts: {
          where: { role: "PRIMARY" },
          include: {
            user: {
              select: { id: true, email: true, name: true, password: true },
            },
          },
        },
      },
    });

    if (!account) return { ok: false, error: "Account not found." };

    const contact = account.contacts[0];
    if (!contact) return { ok: false, error: "No primary contact found." };
    if (!contact.user)
      return { ok: false, error: "No user linked to contact." };

    // Only resend if user hasn't set a password yet
    if (contact.user.password) {
      return { ok: false, error: "This user has already set their password." };
    }

    // Generate new token and send email
    const token = await generatePasswordSetToken(contact.user.id);

    const emailResult = await sendCorporateWelcomeEmail({
      to: contact.user.email ?? account.billingEmail,
      contactName: contact.user.name ?? "there",
      companyName: account.name,
      billingCycle: account.billingCycle,
      paymentMethod: account.paymentMethod,
      paymentTerms: account.paymentTerms,
      discountPercent: account.discountPercent
        ? Number(account.discountPercent)
        : null,
      setPasswordToken: token,
    });

    if (emailResult.error) {
      return { ok: false, error: `Email failed: ${emailResult.error}` };
    }

    return { ok: true };
  } catch (err) {
    console.error("resendCorporateWelcomeEmail error:", err);
    return { ok: false, error: "Failed to resend welcome email." };
  }
}

/** Delete a corporate account (into the Trash, restorable for 30 days).
 *  Only one with no bookings, invoices or trips; otherwise close it. */
export async function deleteCorporateAccount(accountId: string) {
  const admin = await requireAdmin();
  if (!admin) return { ok: false as const, error: "Not authorized" };
  const res = await moveToTrash("corporateAccount", accountId);
  if (!res.ok) return { ok: false as const, error: res.error };
  revalidatePath("/admin/corporate");
  return { ok: true as const };
}
