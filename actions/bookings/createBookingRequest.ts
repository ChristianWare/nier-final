"use server";

import { evaluateCodeForRides } from "@/lib/discounts/discountCodes";
import { db } from "@/lib/db";
import { auth } from "../../auth";
import { calcQuoteCents } from "@/lib/pricing/calcQuote";
import type { AddonPick } from "@/lib/booking/addons";
import { isExtrasError, resolveRideExtras } from "@/lib/booking/addonsServer";
import { BookingStatus, ServicePricingStrategy } from "@prisma/client";
import { randomUUID } from "crypto";
import { sendAdminNotificationsForBookingEvent } from "@/lib/notifications/queue";
import { sendBookingRequestedEmail } from "@/lib/email/sendBookingRequestedEmail";
import { getCompanySettings } from "../../actions/admin/companySettings";
import { formatIsoDate } from "@/lib/timezone";
import {
  LEAD_TIME_MESSAGE_WITH_CALL,
  hoursRequestedError,
  isTooSoonForOnlineBooking,
} from "@/lib/booking/rules";
import {
  pricingStrategyFor,
  vehicleAllowedForTool,
  type PartnerTool,
} from "@/lib/booking/partnerVehicles";

// ✅ Stop input type
type StopInput = {
  address: string;
  placeId?: string | null;
  lat?: number | null;
  lng?: number | null;
};

type CreateBookingRequestInput = {
  serviceTypeId: string;
  vehicleId?: string | null;

  pickupAt: string;
  passengers: number;
  luggage: number;

  pickupAddress: string;
  pickupPlaceId?: string | null;
  pickupLat?: number | null;
  pickupLng?: number | null;

  dropoffAddress: string;
  dropoffPlaceId?: string | null;
  dropoffLat?: number | null;
  dropoffLng?: number | null;

  // Extra stops
  stops?: StopInput[];

  distanceMiles?: number | null;
  durationMinutes?: number | null;

  hoursRequested?: number | null;

  specialRequests?: string | null;

  // Flight info fields
  flightAirline?: string | null;
  flightNumber?: string | null;
  flightScheduledAt?: string | null;
  flightTerminal?: string | null;
  flightGate?: string | null;

  // Guest fields
  guestName?: string | null;
  guestEmail?: string | null;
  guestPhone?: string | null;

  // Phone for logged-in users
  contactPhone?: string | null;
  eventType?: string | null;
  /** @deprecated Ignored. Partner forms send partnerTool instead. */
  skipVehicleActiveCheck?: boolean;
  /** Set by the We-Ko-Pa and Denū booking forms: only their vehicles. */
  partnerTool?: PartnerTool | null;
  /** A discount code the customer applied in the booking tool. */
  discountCode?: string | null;
  /** Add-ons the customer chose (Meet & Greet…). */
  addons?: AddonPick[] | null;
};

function isValidEmail(v: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function numOrNull(v: unknown): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export async function createBookingRequest(input: CreateBookingRequestInput) {
  const session = await auth();
  const userId = (session?.user as { id?: string } | null)?.id ?? null;

  const guestName = (input.guestName ?? "").trim();
  const guestEmail = (input.guestEmail ?? "").trim().toLowerCase();
  const guestPhone = (input.guestPhone ?? "").trim();
  const contactPhone = (input.contactPhone ?? "").trim();

  // Validation for guests
  if (!userId) {
    if (!guestName) return { error: "Please enter your name." as const };
    if (!guestEmail || !isValidEmail(guestEmail))
      return { error: "Please enter a valid email address." as const };
    if (!guestPhone)
      return { error: "Please enter your phone number." as const };
  }

  // Validation for logged-in users - require phone
  if (userId && !contactPhone) {
    return { error: "Please enter a phone number for this trip." as const };
  }

  const pickupAtDate = new Date(input.pickupAt);
  const { timezone } = await getCompanySettings();
  const ymd = formatIsoDate(pickupAtDate, timezone);

  const isBlackout = await db.blackoutDate.findUnique({ where: { ymd } });
  if (isBlackout) {
    return {
      error: "That date is unavailable. Please choose another day." as const,
    };
  }

  // Minimum booking window (src/lib/booking/rules.ts)
  if (isTooSoonForOnlineBooking(pickupAtDate)) {
    return { error: LEAD_TIME_MESSAGE_WITH_CALL };
  }

  // ✅ UPDATED: Fetch service WITH fees
  const service = await db.serviceType.findUnique({
    where: { id: input.serviceTypeId },
    include: {
      fees: {
        where: { active: true },
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          label: true,
          amountCents: true,
        },
      },
    },
  });

  if (!service || !service.active)
    return { error: "Service not available" as const };

  const vehicle = input.vehicleId
    ? await db.vehicle.findUnique({ where: { id: input.vehicleId } })
    : null;

  // Partner vehicles only from their partner's form; others must be active.
  if (
    input.vehicleId &&
    !vehicleAllowedForTool(vehicle, input.partnerTool ?? null)
  ) {
    return { error: "Vehicle not available" as const };
  }

  // Normalize numeric inputs
  const distanceMiles = numOrNull(input.distanceMiles);
  const durationMinutes = numOrNull(input.durationMinutes);
  const hoursRequested = numOrNull(input.hoursRequested);
  if (service.pricingStrategy === ServicePricingStrategy.HOURLY) {
    const hoursError = hoursRequestedError(hoursRequested ?? NaN);
    if (hoursError) return { error: hoursError };
  }

  // Process stops
  const stopsInput = input.stops ?? [];
  const validStops = stopsInput.filter(
    (s) => s.address && s.lat != null && s.lng != null,
  );
  const stopCount = validStops.length;

  // Extra stops and add-ons, priced from the service's settings.
  const extras = await resolveRideExtras({
    serviceTypeId: service.id,
    stopCount,
    picks: input.addons,
  });
  if (isExtrasError(extras)) return { error: extras.error };

  // Validate distance for point-to-point
  if (
    service.pricingStrategy === ServicePricingStrategy.POINT_TO_POINT &&
    (!distanceMiles || distanceMiles <= 0)
  ) {
    return {
      error:
        "Missing route distance. Please re-check the route estimate (miles) before submitting.",
    } as const;
  }

  // ✅ UPDATED: Prepare fees for quote calculation
  const feesForQuote = service.fees.map((f) => ({
    label: f.label,
    amountCents: f.amountCents,
  }));

  // Calculate quote WITH stop count AND fees
  const quote = calcQuoteCents({
    // Partner vehicles are priced at their flat rate.
    pricingStrategy: pricingStrategyFor(vehicle?.name, service.pricingStrategy),

    distanceMiles,
    durationMinutes,
    hoursRequested,
    stopCount,
    stopFeeCents: extras.stopFeeCents,
    addonsCents: extras.addonsCents,
    fees: feesForQuote,

    vehicleMinHours: vehicle?.minHours ?? 0,
    serviceMinHours: service.minHours ?? 0,

    serviceMinFareCents: service.minFareCents,
    serviceBaseFeeCents: service.baseFeeCents,
    servicePerMileCents: service.perMileCents,
    servicePerMinuteCents: service.perMinuteCents,
    servicePerHourCents: service.perHourCents,

    vehicleBaseFareCents: vehicle?.baseFareCents ?? 0,
    vehiclePerMileCents: vehicle?.perMileCents ?? 0,
    vehiclePerMinuteCents: vehicle?.perMinuteCents ?? 0,
    vehiclePerHourCents: vehicle?.perHourCents ?? 0,
  });

  // Discount code: checked again here, on the server's own price. It comes
  // off the ride price and its add-ons (never fees).
  let discountCents = 0;
  let discountCodeId: string | null = null;
  if (input.discountCode?.trim()) {
    const disc = await evaluateCodeForRides({
      code: input.discountCode,
      rides: [
        {
          pickupAt: pickupAtDate,
          rideCents: quote.totalCents - quote.breakdown.totalFeesCents,
        },
      ],
      customer: {
        userId,
        email: guestEmail || null,
        phone: guestPhone || null,
      },
    });
    if (!disc.ok) {
      return { error: `Discount code: ${disc.error}` } as const;
    }
    discountCents = disc.perRideCents[0] ?? 0;
    discountCodeId = disc.codeId;
  }

  const claimToken = userId ? null : randomUUID();

  // Parse flight scheduled time if provided
  const flightScheduledAt = input.flightScheduledAt
    ? new Date(input.flightScheduledAt)
    : null;

  // Calculate stop surcharge separately for storage
  const stopSurchargeCents = extras.stopSurchargeCents;

  // Create booking with stops AND fees
  const booking = await db.booking.create({
    data: {
      userId: userId ?? undefined,
      eventType: input.eventType?.trim() || null,
      guestName: userId ? undefined : guestName,
      guestEmail: userId ? undefined : guestEmail,
      guestPhone: userId ? undefined : guestPhone,
      guestClaimToken: claimToken ?? undefined,

      serviceTypeId: service.id,
      vehicleId: vehicle?.id ?? null,

      status: BookingStatus.PENDING_REVIEW,

      pickupAt: pickupAtDate,
      passengers: input.passengers,
      luggage: input.luggage,

      pickupAddress: input.pickupAddress,
      pickupPlaceId: input.pickupPlaceId ?? null,
      pickupLat: input.pickupLat ?? null,
      pickupLng: input.pickupLng ?? null,

      dropoffAddress: input.dropoffAddress,
      dropoffPlaceId: input.dropoffPlaceId ?? null,
      dropoffLat: input.dropoffLat ?? null,
      dropoffLng: input.dropoffLng ?? null,

      distanceMiles,
      durationMinutes,

      hoursRequested: quote.requestedHours ?? hoursRequested ?? null,
      hoursBilled: quote.billedHours ?? null,

      specialRequests: input.specialRequests ?? null,

      // Flight info fields
      flightAirline: input.flightAirline?.trim() || null,
      flightNumber: input.flightNumber?.trim().toUpperCase() || null,
      flightScheduledAt: flightScheduledAt,
      flightTerminal: input.flightTerminal?.trim() || null,
      flightGate: input.flightGate?.trim().toUpperCase() || null,

      // Store stop count and surcharge
      stopCount,
      stopSurchargeCents,

      subtotalCents: quote.breakdown.subtotalCents - discountCents,
      totalCents: quote.totalCents - discountCents,
      discountCents: discountCents > 0 ? discountCents : null,
      discountCodeId,

      // Create stops as nested records
      stops: {
        create: validStops.map((stop, index) => ({
          stopOrder: index + 1,
          address: stop.address,
          placeId: stop.placeId ?? null,
          lat: stop.lat ?? null,
          lng: stop.lng ?? null,
          waitTimeMinutes: 5,
        })),
      },

      // The add-ons chosen, priced.
      addons: extras.addonsCreate,

      // ✅ NEW: Create fee snapshots as nested records
      fees:
        service.fees.length > 0
          ? {
              create: service.fees.map((fee) => ({
                label: fee.label,
                amountCents: fee.amountCents,
                serviceFeeId: fee.id,
              })),
            }
          : undefined,
    },
    select: { id: true, guestClaimToken: true },
  });

  // Save phone to user profile if logged in and user doesn't have one yet
  if (userId && contactPhone) {
    try {
      const user = await db.user.findUnique({
        where: { id: userId },
        select: { phone: true },
      });

      // Only update if user doesn't have a phone yet (don't overwrite existing)
      if (!user?.phone) {
        await db.user.update({
          where: { id: userId },
          data: { phone: contactPhone },
        });
      }
    } catch (e) {
      // Non-critical - log but don't fail the booking
      console.error("Failed to save phone to user profile:", e);
    }
  }

  // Send notifications IMMEDIATELY (no queue/cron needed)
  try {
    await sendAdminNotificationsForBookingEvent({
      event: "BOOKING_REQUESTED",
      bookingId: booking.id,
    });
  } catch (e) {
    // Non-critical - log but don't fail the booking
    console.error("Failed to send admin notifications:", e);
  }

  // Send confirmation email to customer (guest or logged-in user)
  const customerEmail = userId
    ? (
        await db.user.findUnique({
          where: { id: userId },
          select: { email: true, name: true },
        })
      )?.email
    : guestEmail;

  const customerName = userId
    ? (
        await db.user.findUnique({
          where: { id: userId },
          select: { name: true },
        })
      )?.name
    : guestName;

  if (customerEmail) {
    try {
      const APP_URL = process.env.APP_URL || "http://localhost:3000";
      const trackingUrl = claimToken
        ? `${APP_URL}/book/track?t=${encodeURIComponent(claimToken)}`
        : null;

      await sendBookingRequestedEmail({
        to: customerEmail,
        name: customerName,
        pickupAtISO: pickupAtDate.toISOString(),
        pickupAddress: input.pickupAddress,
        dropoffAddress: input.dropoffAddress,
        serviceName: service.name,
        vehicleName: vehicle?.name ?? "Standard",
        passengers: input.passengers,
        luggage: input.luggage,
        bookingId: booking.id,
        trackingUrl,
      });
    } catch (e) {
      // Non-critical - log but don't fail the booking
      console.error("Failed to send booking confirmation email:", e);
    }
  }

  return {
    success: true as const,
    bookingId: booking.id,
    claimToken: booking.guestClaimToken ?? null,
  };
}
