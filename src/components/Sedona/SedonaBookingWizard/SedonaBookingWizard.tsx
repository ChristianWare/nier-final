/* eslint-disable react-hooks/incompatible-library */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { DatePicker, TimePicker } from "@/components/shared/DatePicker";
import styles from "./SedonaBookingWizard.module.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import toast from "react-hot-toast";
import {
  scrollToFirstError,
  scrollToSection,
} from "@/lib/booking/scrollToFirstError";
import { useSession } from "next-auth/react";
import { createBookingRequest } from "../../../../actions/bookings/createBookingRequest";
import {
  createTripGroupBooking,
  type CreateTripGroupInput,
} from "../../../../actions/bookings/createTripGroupBooking";
import { isPickupTooSoon, localToUtcIso } from "@/lib/timezone";
import {
  BOOKING_LEAD_MINUTES,
  LEAD_TIME_MESSAGE,
} from "@/lib/booking/rules";
import SedonaAddressInput, {
  type SedonaPlace,
} from "../SedonaAddressInput/SedonaAddressInput";
import { useDirtyForm } from "@/components/shared/DirtyFormProvider/DirtyFormProvider";
import BookingDateTimeWithBlackouts from "@/components/BookingPage/BookingDateTimeWithBlackouts/BookingDateTimeWithBlackouts";
import LayoutWrapper from "@/components/shared/LayoutWrapper";
import Modal from "@/components/shared/Modal/Modal";
import BookingWizardChecklist, {
  type ChecklistItem,
} from "@/components/BookingPage/BookingWizardChecklist/BookingWizardChecklist";
import WizardTabs from "@/components/BookingPage/BookWizard/WizardTabs";
import FlightLookupInput from "@/components/BookingPage/FlightLookupInput/FlightLookupInput";
import Button from "@/components/shared/Button/Button";

// ─── Fixed Locations ──────────────────────────────────────────────────────────
const SKY_HARBOR: SedonaPlace = {
  address:
    "Phoenix Sky Harbor International Airport, 3400 E Sky Harbor Blvd, Phoenix, AZ 85034",
  placeId: "ChIJZdhEDEkIK4cRNzclNAHbFOg",
  lat: 33.4373,
  lng: -112.0078,
};

// Sky Harbor to Sedona, about 116 miles and two hours. The rate is flat, so
// this is only saved on the booking for dispatch.
const SEDONA_ROUTE = { distanceMiles: 116, durationMinutes: 120 };

// Biggest group the tool books online: two 28-passenger mini-buses.
const MAX_PASSENGERS_ONLINE = 56;

/** What guests see for each Sedona vehicle (Admin → Vehicle Categories names
 *  them "Sedona SUV" and so on). */
const VEHICLE_LABELS: Record<string, { one: string; many: string }> = {
  "Sedona SUV": { one: "Executive SUV", many: "Executive SUVs" },
  "Sedona Sprinter": {
    one: "13-passenger Sprinter",
    many: "13-passenger Sprinters",
  },
  "Sedona Mini-Bus 22": {
    one: "22-passenger mini-bus",
    many: "22-passenger mini-buses",
  },
  "Sedona Mini-Bus 28": {
    one: "28-passenger mini-bus",
    many: "28-passenger mini-buses",
  },
};

function vehicleLabel(v: { name: string }, count = 1) {
  const l = VEHICLE_LABELS[v.name];
  if (!l) return v.name;
  return count === 1 ? l.one : l.many;
}

// ─── Types ────────────────────────────────────────────────────────────────────
type Direction = "to_sedona" | "from_sedona";

export type SedonaVehicleDTO = {
  id: string;
  name: string;
  description: string | null;
  capacity: number;
  luggageCapacity: number;
  imageUrl: string | null;
  minHours: number;
  baseFareCents: number;
  perMileCents: number;
  perMinuteCents: number;
  perHourCents: number;
  active: boolean;
  sortOrder: number;
  callForPricing: boolean;
  callForPricingMessage: string | null;
};

export type SedonaServiceTypeDTO = {
  id: string;
  name: string;
  slug: string;
  pricingStrategy: string;
  minFareCents: number;
  baseFeeCents: number;
  perMileCents: number;
  perMinuteCents: number;
  perHourCents: number;
  minHours: number;
  active: boolean;
  sortOrder: number;
  airportLeg: string;
  airports: any[];
  fees: { id: string; label: string; amountCents: number }[];
};

type FormValues = {
  pickupAtDate: string;
  pickupAtTime: string;
  passengers: number;
  luggage: number;
  flightNumber: string;
  flightAirline: string;
  flightScheduledAtDate: string;
  flightScheduledAtTime: string;
  flightTerminal: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  contactPhone: string;
  specialRequests: string;
};

type SavedLeg = {
  id: string;
  direction: Direction;
  home: SedonaPlace;
  pickupAt: string;
  pickupAtDate: string;
  pickupAtTime: string;
  passengers: number;
  luggage: number;
  vehicleConfigLabel: string;
  vehicleId: string;
  estimateCents: number;
  specialRequests: string | null;
  flightAirline: string | null;
  flightNumber: string | null;
  flightScheduledAt: string | null;
  flightTerminal: string | null;
};

type VehicleConfig = {
  /** Each vehicle used, biggest first, with how many. */
  parts: { vehicle: SedonaVehicleDTO; count: number }[];
  totalCents: number;
  totalCapacity: number;
  primaryVehicleId: string;
  label: string;
  isMultiVehicle: boolean;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
/** The cheapest mix of vehicles that seats the whole group. Fewer vehicles
 *  wins a tie. */
export function calcVehicleConfig(
  passengers: number,
  vehicles: SedonaVehicleDTO[],
): VehicleConfig | null {
  if (passengers <= 0 || vehicles.length === 0) return null;

  // Biggest first, so the label reads "1 × mini-bus + 1 × SUV".
  const list = [...vehicles].sort((a, b) => b.capacity - a.capacity);
  let best: { counts: number[]; cost: number; used: number } | null = null;

  const counts = list.map(() => 0);
  const search = (i: number, seats: number, cost: number, used: number) => {
    if (best && cost > best.cost) return;
    if (seats >= passengers) {
      if (!best || cost < best.cost || (cost === best.cost && used < best.used)) {
        best = { counts: [...counts], cost, used };
      }
      return;
    }
    if (i >= list.length) return;
    const v = list[i];
    const most = Math.ceil((passengers - seats) / Math.max(1, v.capacity));
    for (let n = most; n >= 0; n--) {
      counts[i] = n;
      search(i + 1, seats + n * v.capacity, cost + n * v.baseFareCents, used + n);
    }
    counts[i] = 0;
  };
  search(0, 0, 0, 0);
  const found = best as { counts: number[]; cost: number; used: number } | null;
  if (!found) return null;

  const parts = list
    .map((vehicle, i) => ({ vehicle, count: found.counts[i] }))
    .filter((p) => p.count > 0);

  return {
    parts,
    totalCents: found.cost,
    totalCapacity: parts.reduce((s, p) => s + p.count * p.vehicle.capacity, 0),
    primaryVehicleId: parts[0].vehicle.id,
    label: parts
      .map((p) => `${p.count} × ${vehicleLabel(p.vehicle, p.count)}`)
      .join(" + "),
    isMultiVehicle: found.used > 1,
  };
}

/** 104500 → "1,045" */
function dollars(cents: number) {
  return (cents / 100).toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function isAirportPickupDirection(d: Direction | "") {
  return d === "to_sedona";
}

function directionLabel(d: Direction) {
  return d === "to_sedona" ? "Sky Harbor → Sedona" : "Sedona → Sky Harbor";
}

function isValidEmail(v: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function isValidPhone(raw: string | null | undefined): boolean | string {
  if (!raw) return "Please enter a phone number.";
  const digits = raw.replace(/\D/g, "");
  if (digits.length !== 10) return "Phone number must be 10 digits.";
  if (digits.slice(3, 6) === "555") return "Please enter a real phone number.";
  if (/^(\d)\1{9}$/.test(digits)) return "Please enter a real phone number.";
  if (digits === "1234567890") return "Please enter a real phone number.";
  return true;
}

function formatPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10)
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  return raw;
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function SedonaBookingWizard({
  serviceType,
  vehicles,
  userPhone,
  companyTimezone,
  companyTimezoneLabel,
}: {
  serviceType: SedonaServiceTypeDTO;
  vehicles: SedonaVehicleDTO[];
  userPhone?: string | null;
  companyTimezone: string;
  companyTimezoneLabel: string;
}) {
  const router = useRouter();
  const { data: session } = useSession();
  const isAuthed = Boolean(session?.user);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [direction, setDirection] = useState<Direction | "">("");
  // The guest's home in Sedona (pickup or drop-off).
  const [home, setHome] = useState<SedonaPlace | null>(null);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [savedLegs, setSavedLegs] = useState<SavedLeg[]>([]);
  const [removeLegId, setRemoveLegId] = useState<string | null>(null);

  const wizardTopRef = useRef<HTMLDivElement | null>(null);
  const phoneWasPrefilled = useRef(Boolean(userPhone?.trim()));

  const {
    register,
    watch,
    setValue,
    trigger,
    clearErrors,
    getValues,
    formState: { errors },
  } = useForm<FormValues>({
    mode: "onTouched",
    defaultValues: {
      pickupAtDate: "",
      pickupAtTime: "",
      passengers: 0,
      luggage: 0,
      flightNumber: "",
      flightAirline: "",
      flightScheduledAtDate: "",
      flightScheduledAtTime: "",
      flightTerminal: "",
      guestName: "",
      guestEmail: "",
      guestPhone: "",
      contactPhone: userPhone ?? "",
      specialRequests: "",
    },
  });

  const pickupAtDate = watch("pickupAtDate");
  const pickupAtTime = watch("pickupAtTime");
  const passengers = watch("passengers");
  const luggage = watch("luggage");
  const guestName = watch("guestName");
  const guestEmail = watch("guestEmail");
  const guestPhone = watch("guestPhone");
  const contactPhone = watch("contactPhone");
  const flightNumber = watch("flightNumber");
  const flightAirline = watch("flightAirline");
  const flightScheduledAtDate = watch("flightScheduledAtDate");
  const flightScheduledAtTime = watch("flightScheduledAtTime");
  const flightTerminal = watch("flightTerminal");

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth <= 1068);
    check();
    window.addEventListener("resize", check);
    return () => window.removeEventListener("resize", check);
  }, []);

  const wizardHasInput = Boolean(
    direction ||
    home ||
    pickupAtDate ||
    pickupAtTime ||
    passengers > 0 ||
    savedLegs.length > 0 ||
    guestName?.trim() ||
    guestEmail?.trim() ||
    guestPhone?.trim(),
  );
  useDirtyForm("sedona-booking-wizard", wizardHasInput && !submitted);

  const vehicleConfig = useMemo(
    () => (passengers > 0 ? calcVehicleConfig(passengers, vehicles) : null),
    [passengers, vehicles],
  );

  // Online bookings need the same notice as the main booking page.
  const timeIsStale = useMemo(() => {
    if (!pickupAtDate || !pickupAtTime) return false;
    return isPickupTooSoon(
      pickupAtDate,
      pickupAtTime,
      companyTimezone,
      BOOKING_LEAD_MINUTES,
    );
  }, [pickupAtDate, pickupAtTime, companyTimezone]);

  const isAirportPickup = isAirportPickupDirection(direction);
  const homeOrBlank: SedonaPlace = home ?? {
    address: "",
    placeId: null,
    lat: 0,
    lng: 0,
  };
  const pickupLocation = isAirportPickup ? SKY_HARBOR : homeOrBlank;
  const dropoffLocation = isAirportPickup ? homeOrBlank : SKY_HARBOR;
  const route = SEDONA_ROUTE;
  const hasFlightInfo =
    flightAirline || flightNumber || flightScheduledAtDate || flightTerminal;

  const isMultiLeg = savedLegs.length > 0;
  const savedLegsTotal = savedLegs.reduce((sum, l) => sum + l.estimateCents, 0);
  const groupEstimateTotal = savedLegsTotal + (vehicleConfig?.totalCents ?? 0);

  useEffect(() => {
    register("pickupAtDate", { required: "Please choose a pickup date." });
    register("pickupAtTime", { required: "Please choose a pickup time." });
    register("passengers", {
      valueAsNumber: true,
      required: "Please select the number of passengers.",
      min: { value: 1, message: "At least 1 passenger is required." },
    });
    register("luggage", {
      valueAsNumber: true,
      min: { value: 0, message: "Luggage cannot be negative." },
    });
    register("guestName", {
      validate: (v) =>
        isAuthed ? true : v.trim() ? true : "Please enter your name.",
    });
    register("guestEmail", {
      validate: (v) => {
        if (isAuthed) return true;
        const e = v.trim().toLowerCase();
        if (!e) return "Please enter your email address.";
        if (!isValidEmail(e)) return "Please enter a valid email address.";
        return true;
      },
    });
    register("guestPhone", {
      validate: (v) => (isAuthed ? true : isValidPhone(v)),
    });
    register("contactPhone", {
      validate: (v) => (isAuthed ? isValidPhone(v) : true),
    });
  }, [register, isAuthed]);

  const prevStepRef = useRef<1 | 2 | 3 | null>(null);

  useEffect(() => {
    if (prevStepRef.current === null) {
      prevStepRef.current = step;
      return;
    }
    if (prevStepRef.current !== step) {
      wizardTopRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      prevStepRef.current = step;
    }
  }, [step]);

  /** True when the Sedona address is set; otherwise says what's missing. */
  function checkHome(): boolean {
    if (home) return true;
    setHomeError("Pick your Sedona address from the suggestions.");
    toast.error("Please add your Sedona address.");
    scrollToSection("sedona-field-home");
    return false;
  }

  async function goStep2() {
    if (!direction) {
      toast.error("Please select a direction.");
      scrollToSection("sedona-field-direction");
      return;
    }
    if (!checkHome()) return;
    if (timeIsStale) {
      toast.error(LEAD_TIME_MESSAGE);
      scrollToSection("sedona-field-datetime");
      return;
    }
    const ok = await trigger(["pickupAtDate", "pickupAtTime", "passengers"], {
      shouldFocus: false,
    });
    if (!ok) {
      toast.error("Please complete all required fields.");
      scrollToFirstError();
      return;
    }
    if (!vehicleConfig) {
      toast.error("Please select the number of passengers.");
      scrollToSection("sedona-field-passengers");
      return;
    }
    setStep(2);
  }

  function buildFlightIso(date: string, time: string): string | null {
    if (date && time) return localToUtcIso(date, time, companyTimezone);
    if (date) return localToUtcIso(date, "00:00", companyTimezone);
    return null;
  }

  async function addAnotherRide() {
    if (!direction) {
      toast.error("Please select a direction.");
      scrollToSection("sedona-field-direction");
      setStep(1);
      return;
    }
    if (!checkHome()) {
      setStep(1);
      return;
    }
    if (timeIsStale) {
      toast.error(LEAD_TIME_MESSAGE);
      scrollToSection("sedona-field-datetime");
      setStep(1);
      return;
    }
    const ok = await trigger(["pickupAtDate", "pickupAtTime", "passengers"], {
      shouldFocus: false,
    });
    if (!ok) {
      toast.error("Please complete all required fields.");
      scrollToFirstError();
      return;
    }
    if (!vehicleConfig) {
      toast.error("Please select the number of passengers.");
      scrollToSection("sedona-field-passengers");
      return;
    }

    const v = getValues();
    const pickupAtIso = localToUtcIso(
      v.pickupAtDate,
      v.pickupAtTime,
      companyTimezone,
    );

    const multiVehicleNote = vehicleConfig.isMultiVehicle
      ? `⚠️ MULTI-VEHICLE: ${vehicleConfig.label} required for ${v.passengers} passengers. Total: $${(vehicleConfig.totalCents / 100).toFixed(2)}. Dispatch must coordinate all vehicles.`
      : "";
    const combinedRequests = [multiVehicleNote, v.specialRequests?.trim()]
      .filter(Boolean)
      .join("\n\n");

    const newLeg: SavedLeg = {
      id: `leg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      direction: direction as Direction,
      home: home as SedonaPlace,
      pickupAt: pickupAtIso,
      pickupAtDate: v.pickupAtDate,
      pickupAtTime: v.pickupAtTime,
      passengers: v.passengers,
      luggage: v.luggage,
      vehicleConfigLabel: vehicleConfig.label,
      vehicleId: vehicleConfig.primaryVehicleId,
      estimateCents: vehicleConfig.totalCents,
      specialRequests: combinedRequests || null,
      flightAirline: v.flightAirline || null,
      flightNumber: v.flightNumber || null,
      flightScheduledAt: buildFlightIso(
        v.flightScheduledAtDate,
        v.flightScheduledAtTime,
      ),
      flightTerminal: v.flightTerminal || null,
    };

    setSavedLegs((prev) => [...prev, newLeg]);

    setValue("pickupAtDate", "", { shouldDirty: false });
    setValue("pickupAtTime", "", { shouldDirty: false });
    setValue("passengers", 0, { shouldDirty: false });
    setValue("luggage", 0, { shouldDirty: false });
    setValue("flightAirline", "", { shouldDirty: false });
    setValue("flightNumber", "", { shouldDirty: false });
    setValue("flightScheduledAtDate", "", { shouldDirty: false });
    setValue("flightScheduledAtTime", "", { shouldDirty: false });
    setValue("flightTerminal", "", { shouldDirty: false });
    setValue("specialRequests", "", { shouldDirty: false });
    // The usual next ride is the way back, from the same home.
    setDirection(direction === "to_sedona" ? "from_sedona" : "to_sedona");
    clearErrors();

    toast.success(`Ride ${savedLegs.length + 1} added to your trip!`);
    setStep(1);
  }

  function confirmRemoveLeg() {
    if (!removeLegId) return;
    setSavedLegs((prev) => prev.filter((l) => l.id !== removeLegId));
    setRemoveLegId(null);
    toast.success("Ride removed from trip.");
  }

  async function handleSubmit() {
    if (submitting || submitted) return;

    const contactFields: (keyof FormValues)[] = isAuthed
      ? ["contactPhone"]
      : ["guestName", "guestEmail", "guestPhone"];
    const ok = await trigger(contactFields, { shouldFocus: false });
    if (!ok) {
      toast.error("Please complete your contact information.");
      scrollToFirstError();
      return;
    }

    const v = getValues();
    if (!vehicleConfig) {
      toast.error("Vehicle configuration error. Please start over.");
      return;
    }
    if (!home) {
      setStep(1);
      checkHome();
      return;
    }

    const pickupAtIso = localToUtcIso(
      v.pickupAtDate,
      v.pickupAtTime,
      companyTimezone,
    );
    const flightScheduledAtIso = buildFlightIso(
      v.flightScheduledAtDate,
      v.flightScheduledAtTime,
    );

    const multiVehicleNote = vehicleConfig.isMultiVehicle
      ? `⚠️ MULTI-VEHICLE: ${vehicleConfig.label} required for ${v.passengers} passengers. Total: $${(vehicleConfig.totalCents / 100).toFixed(2)}. Dispatch must coordinate all vehicles.`
      : "";
    const combinedRequests = [multiVehicleNote, v.specialRequests?.trim()]
      .filter(Boolean)
      .join("\n\n");

    setSubmitting(true);

    try {
      if (savedLegs.length > 0) {
        const currentLeg = {
          serviceTypeId: serviceType.id,
          vehicleId: vehicleConfig.primaryVehicleId,
          pickupAt: pickupAtIso,
          passengers: v.passengers,
          luggage: v.luggage || 0,
          pickupAddress: pickupLocation.address,
          pickupPlaceId: pickupLocation.placeId,
          pickupLat: pickupLocation.lat,
          pickupLng: pickupLocation.lng,
          dropoffAddress: dropoffLocation.address,
          dropoffPlaceId: dropoffLocation.placeId,
          dropoffLat: dropoffLocation.lat,
          dropoffLng: dropoffLocation.lng,
          stops: [],
          distanceMiles: route.distanceMiles,
          durationMinutes: route.durationMinutes,
          hoursRequested: null,
          specialRequests: combinedRequests || null,
          flightAirline: v.flightAirline || null,
          flightNumber: v.flightNumber || null,
          flightScheduledAt: flightScheduledAtIso,
          flightTerminal: v.flightTerminal || null,
          flightGate: null,
          eventType: "Airport Transfer — Sedona Epic Stays",
        };

        const allLegs = [
          ...savedLegs.map((sl) => {
            const slIsAirportPickup = isAirportPickupDirection(sl.direction);
            const slPickup = slIsAirportPickup ? SKY_HARBOR : sl.home;
            const slDropoff = slIsAirportPickup ? sl.home : SKY_HARBOR;
            const slRoute = SEDONA_ROUTE;
            return {
              serviceTypeId: serviceType.id,
              vehicleId: sl.vehicleId,
              pickupAt: sl.pickupAt,
              passengers: sl.passengers,
              luggage: sl.luggage,
              pickupAddress: slPickup.address,
              pickupPlaceId: slPickup.placeId,
              pickupLat: slPickup.lat,
              pickupLng: slPickup.lng,
              dropoffAddress: slDropoff.address,
              dropoffPlaceId: slDropoff.placeId,
              dropoffLat: slDropoff.lat,
              dropoffLng: slDropoff.lng,
              stops: [],
              distanceMiles: slRoute.distanceMiles,
              durationMinutes: slRoute.durationMinutes,
              hoursRequested: null,
              specialRequests: sl.specialRequests,
              flightAirline: sl.flightAirline,
              flightNumber: sl.flightNumber,
              flightScheduledAt: sl.flightScheduledAt,
              flightTerminal: sl.flightTerminal,
              flightGate: null,
              eventType: "Airport Transfer — Sedona Epic Stays",
            };
          }),
          currentLeg,
        ];

        const groupInput: CreateTripGroupInput = {
          legs: allLegs,
          guestName: isAuthed ? null : v.guestName.trim(),
          guestEmail: isAuthed ? null : v.guestEmail.trim().toLowerCase(),
          guestPhone: isAuthed ? null : v.guestPhone.trim(),
          contactPhone: isAuthed ? v.contactPhone?.trim() : null,
          partnerTool: "sedona",
        };

        const groupRes = (await createTripGroupBooking(groupInput)) as any;
        if (groupRes?.error) {
          toast.error(groupRes.error);
          setSubmitting(false);
          return;
        }
        setSubmitted(true);
        toast.success(`Trip submitted! (${allLegs.length} rides)`);
        const firstId = groupRes?.firstBookingId ?? null;
        const claimToken = groupRes?.claimToken ?? null;
        const href = firstId
          ? claimToken
            ? `/book/success?id=${encodeURIComponent(String(firstId))}&t=${encodeURIComponent(String(claimToken))}`
            : `/book/success?id=${encodeURIComponent(String(firstId))}`
          : "/book/success";
        router.push(href);
        return;
      }

      const res = (await createBookingRequest({
        serviceTypeId: serviceType.id,
        vehicleId: vehicleConfig.primaryVehicleId,
        pickupAt: pickupAtIso,
        passengers: v.passengers,
        luggage: v.luggage || 0,
        pickupAddress: pickupLocation.address,
        pickupPlaceId: pickupLocation.placeId,
        pickupLat: pickupLocation.lat,
        pickupLng: pickupLocation.lng,
        dropoffAddress: dropoffLocation.address,
        dropoffPlaceId: dropoffLocation.placeId,
        dropoffLat: dropoffLocation.lat,
        dropoffLng: dropoffLocation.lng,
        contactPhone: isAuthed ? v.contactPhone?.trim() || null : null,
        stops: [],
        distanceMiles: route.distanceMiles,
        durationMinutes: route.durationMinutes,
        hoursRequested: null,
        specialRequests: combinedRequests || null,
        flightAirline: v.flightAirline || null,
        flightNumber: v.flightNumber || null,
        flightScheduledAt: flightScheduledAtIso,
        flightTerminal: v.flightTerminal || null,
        flightGate: null,
        guestName: isAuthed ? null : v.guestName.trim(),
        guestEmail: isAuthed ? null : v.guestEmail.trim().toLowerCase(),
        guestPhone: isAuthed ? null : v.guestPhone.trim(),
        eventType: "Airport Transfer — Sedona Epic Stays",
        partnerTool: "sedona",
      })) as any;

      if (res?.error) {
        toast.error(res.error);
        setSubmitting(false);
        return;
      }

      setSubmitted(true);
      toast.success("Request submitted!");
      const bookingId = res?.bookingId ?? null;
      const claimToken = res?.claimToken ?? null;
      const href = bookingId
        ? claimToken
          ? `/book/success?id=${encodeURIComponent(String(bookingId))}&t=${encodeURIComponent(String(claimToken))}`
          : `/book/success?id=${encodeURIComponent(String(bookingId))}`
        : "/book/success";
      router.push(href);
    } catch (e: any) {
      toast.error(e?.message ?? "Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  function labelCx(hasError: boolean) {
    return `cardTitle h5${hasError ? " redBorder" : ""}`;
  }

  const currentDirectionLabel = direction
    ? directionLabel(direction as Direction)
    : null;

  const checklistDateTimeLabel = useMemo(() => {
    if (!pickupAtDate || !pickupAtTime) return null;
    try {
      const [, m, d] = pickupAtDate.split("-");
      const [hStr, mStr] = pickupAtTime.split(":");
      let h = parseInt(hStr, 10);
      const ampm = h >= 12 ? "PM" : "AM";
      if (h === 0) h = 12;
      else if (h > 12) h -= 12;
      return `${m}/${d} @ ${h}:${mStr}${ampm}`;
    } catch {
      return `${pickupAtDate} ${pickupAtTime}`;
    }
  }, [pickupAtDate, pickupAtTime]);

  const hasContactInfo = isAuthed
    ? Boolean(contactPhone?.trim())
    : Boolean(guestName.trim() && guestEmail.trim() && guestPhone.trim());

  const contactLabel = useMemo(() => {
    if (isAuthed) {
      const phone = contactPhone?.trim();
      return phone ? formatPhone(phone) : null;
    }
    return guestName.trim() || null;
  }, [isAuthed, contactPhone, guestName]);

  const checklistItems = useMemo<ChecklistItem[]>(
    () => [
      {
        key: "direction",
        label: "Direction",
        description: "Where are you headed?",
        isComplete: Boolean(direction),
        value: currentDirectionLabel,
        step: 1,
        priority: "critical",
        sectionId: "sedona-field-direction",
      },
      {
        key: "home",
        label: "Sedona Address",
        description: "Where you're staying",
        isComplete: Boolean(home),
        value: home ? home.address.split(",")[0] : null,
        step: 1,
        priority: "critical",
        sectionId: "sedona-field-home",
      },
      {
        key: "datetime",
        label: "Date & Time",
        description: "Select your pickup date and time",
        isComplete: Boolean(pickupAtDate && pickupAtTime),
        value: checklistDateTimeLabel,
        step: 1,
        priority: "critical",
        sectionId: "sedona-field-datetime",
      },
      {
        key: "passengers",
        label: "Passengers & Bags",
        description: "How many in your group?",
        isComplete: passengers > 0,
        value:
          passengers > 0
            ? `${passengers} passenger${passengers !== 1 ? "s" : ""}, ${luggage} bag${luggage !== 1 ? "s" : ""}`
            : null,
        step: 1,
        priority: "critical",
        sectionId: "sedona-field-passengers",
      },
      {
        key: "vehicle",
        label: "Vehicle",
        description: "Auto-selected based on party size",
        isComplete: vehicleConfig !== null,
        value: vehicleConfig
          ? `${vehicleConfig.label} · $${dollars(vehicleConfig.totalCents)} flat`
          : null,
        step: 2,
        priority: "critical",
        sectionId: "sedona-field-vehicle",
      },
      {
        key: "contact",
        label: "Contact Info",
        description: "Name, email, and phone",
        isComplete: hasContactInfo,
        value: contactLabel,
        step: 3,
        priority: "important",
        sectionId: "sedona-field-contact",
      },
    ],
    [
      direction,
      home,
      currentDirectionLabel,
      pickupAtDate,
      pickupAtTime,
      checklistDateTimeLabel,
      passengers,
      luggage,
      vehicleConfig,
      hasContactInfo,
      contactLabel,
    ],
  );

  const checklistStepLabels: Record<number, string> = {
    1: "Trip Details",
    2: "Vehicle & Flight",
    3: "Confirm",
  };

  const checklistNode = (
    <BookingWizardChecklist
      currentStep={step}
      onGoToStep={(s) => {
        if (s < step) setStep(s as 1 | 2 | 3);
      }}
      hasService={false}
      serviceName={null}
      hasDateTime={false}
      dateTimeLabel={null}
      hasPickup={false}
      pickupLabel={null}
      hasDropoff={false}
      dropoffLabel={null}
      hasPassengersLuggage={false}
      passengersLuggageLabel={null}
      hasVehicle={false}
      vehicleName={null}
      estimateLabel={null}
      hasContactInfo={false}
      contactLabel={null}
      customItems={checklistItems}
      customStepLabels={checklistStepLabels}
    />
  );

  return (
    <section id='sedona-booking' className={styles.container}>
      <LayoutWrapper>
        <div ref={wizardTopRef} className={styles.wizardTop} />

        <div className={styles.content}>
          {!isMobile && (
            <div className={styles.checklistContainer}>{checklistNode}</div>
          )}

          <div className={styles.right}>
            <div className={styles.wizard}>
              <WizardTabs
                title='Book a ride'
                step={step}
                onGoToStep={(n) => setStep(n)}
              />

              {/* ── STEP 1 ─────────────────────────────────────────── */}
              {step === 1 && (
                <div className={`${styles.contentBox} ${styles.stepPane}`}>
                  <h2 className='underline'>1. Trip details</h2>
                  <p className='subheading'>
                    {isMultiLeg
                      ? `Adding ride ${savedLegs.length + 1} to your trip`
                      : "Date, time, and party size"}
                  </p>

                  {isMultiLeg && (
                    <div className={styles.savedLegsBanner}>
                      <strong>
                        🗓️ {savedLegs.length} ride
                        {savedLegs.length > 1 ? "s" : ""} added
                      </strong>
                      <span style={{ opacity: 0.7, marginLeft: 8 }}>
                        (${dollars(savedLegsTotal)} so far)
                      </span>
                    </div>
                  )}

                  {/* Direction */}
                  <div id='sedona-field-direction' className={styles.sectionBox}>
                    <label className={labelCx(false)}>Direction</label>
                    <select
                      value={direction}
                      onChange={(e) =>
                        setDirection(e.target.value as Direction | "")
                      }
                      className='selectBorder emptySmall'
                    >
                      <option value=''>Select a direction...</option>
                      <option value='to_sedona'>
                        Sky Harbor → Sedona
                      </option>
                      <option value='from_sedona'>
                        Sedona → Sky Harbor
                      </option>
                    </select>
                    {direction && (
                      <p className='miniNote'>
                        {isAirportPickup
                          ? "Pickup at Phoenix Sky Harbor — drop-off at your Sedona home."
                          : "Pickup at your Sedona home — drop-off at Phoenix Sky Harbor."}
                      </p>
                    )}
                  </div>

                  {/* Sedona address */}
                  <div id='sedona-field-home' className={styles.sectionBox}>
                    <label className={labelCx(Boolean(homeError))}>
                      Your Sedona address
                    </label>
                    <SedonaAddressInput
                      value={home}
                      onChange={(place) => {
                        setHome(place);
                        setHomeError(null);
                      }}
                      onError={setHomeError}
                    />
                    {homeError ? (
                      <p className={`miniNote ${styles.fieldError}`}>
                        {homeError}
                      </p>
                    ) : (
                      <p className='miniNote'>
                        The home you&apos;re staying at in Sedona or the Village
                        of Oak Creek.
                      </p>
                    )}
                  </div>

                  {/* Date & time */}
                  <div id='sedona-field-datetime' className={styles.sectionBox}>
                    <label className={labelCx(false)}>
                      Pickup date &amp; time
                    </label>
                    <BookingDateTimeWithBlackouts
                      dateError={Boolean(errors.pickupAtDate)}
                      timeError={Boolean(errors.pickupAtTime)}
                      date={pickupAtDate}
                      time={pickupAtTime}
                      onChangeDate={(d) => {
                        setValue("pickupAtDate", d, {
                          shouldDirty: true,
                          shouldValidate: false,
                        });
                        clearErrors("pickupAtDate");
                      }}
                      onChangeTime={(t) => {
                        setValue("pickupAtTime", t, {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                        clearErrors("pickupAtTime");
                      }}
                      timeZone={companyTimezone}
                    />
                    <p className='miniNote'>
                      🕐 All times are in {companyTimezoneLabel}
                    </p>
                    {timeIsStale && (
                      <p
                        className='miniNote'
                        style={{
                          color: "rgba(180,0,0,0.85)",
                          fontWeight: 700,
                          fontSize: 16,
                          letterSpacing: "normal",
                          lineHeight: 1.2,
                        }}
                      >
                        {LEAD_TIME_MESSAGE} Please choose a later date or time.
                      </p>
                    )}
                  </div>

                  {/* Passengers & Luggage */}
                  <div id='sedona-field-passengers' className={styles.sectionBox}>
                    <div className={styles.fieldRow}>
                      <div style={{ display: "grid", gap: 10 }}>
                        <label className={labelCx(Boolean(errors.passengers))}>
                          Passengers
                        </label>
                        <select
                          value={passengers}
                          onChange={(e) => {
                            setValue("passengers", Number(e.target.value), {
                              shouldDirty: true,
                              shouldValidate: true,
                            });
                            clearErrors("passengers");
                          }}
                          className='selectBorder emptySmall'
                        >
                          <option value={0}>Select...</option>
                          {Array.from(
                            { length: MAX_PASSENGERS_ONLINE },
                            (_, i) => i + 1,
                          ).map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                        <p className='miniNote'>
                          Groups over {MAX_PASSENGERS_ONLINE}?{" "}
                          <a
                            href='tel:+14803006003'
                            className={styles.inlineLink}
                          >
                            Call us
                          </a>{" "}
                          for a custom quote.
                        </p>
                      </div>

                      <div style={{ display: "grid", gap: 10 }}>
                        <label className='cardTitle h5'>Luggage</label>
                        <select
                          value={luggage}
                          onChange={(e) =>
                            setValue("luggage", Number(e.target.value), {
                              shouldDirty: true,
                            })
                          }
                          className='selectBorder emptySmall'
                        >
                          {Array.from({ length: 15 }, (_, i) => i).map((n) => (
                            <option key={n} value={n}>
                              {n}
                            </option>
                          ))}
                        </select>
                        <p className='miniNote'>
                          Include all checked bags in your count
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Vehicle preview */}
                  {vehicleConfig && (
                    <div className={styles.vehiclePreview}>
                      <div className={styles.vehiclePreviewTop}>
                        <span className={styles.vehiclePreviewLabel}>
                          Recommended for {passengers} passenger
                          {passengers !== 1 ? "s" : ""}
                        </span>
                        <span className={styles.vehiclePreviewPrice}>
                          ${dollars(vehicleConfig.totalCents)}{" "}
                          <span className={styles.vehiclePreviewUnit}>
                            flat rate
                          </span>
                        </span>
                      </div>
                      <p className={styles.vehiclePreviewConfig}>
                        {vehicleConfig.label}
                      </p>
                      {vehicleConfig.isMultiVehicle && (
                        <p className={styles.vehiclePreviewMulti}>
                          ✦ Multiple vehicles dispatched and coordinated to
                          arrive together.
                        </p>
                      )}
                    </div>
                  )}

                  <div className={styles.btnContainer}>
                    <Button
                      type='button'
                      text='Next: Vehicle & Flight →'
                      btnType='greenReg'
                      onClick={goStep2}
                    />
                  </div>
                </div>
              )}

              {/* ── STEP 2 ─────────────────────────────────────────── */}
              {step === 2 && vehicleConfig && (
                <div className={`${styles.contentBox} ${styles.stepPane}`}>
                  <h2 className='underline'>2. Vehicle &amp; Flight</h2>
                  <p className='subheading'>
                    Confirm your vehicle and add optional flight details
                  </p>

                  <div id='sedona-field-vehicle' className={styles.vehicleCard}>
                    <div className={styles.vehicleCardTop}>
                      <div>
                        <span className={styles.vehicleCardEyebrow}>
                          Your vehicle
                          {vehicleConfig.isMultiVehicle ? "s" : ""}
                        </span>
                        <h4 className={styles.vehicleCardName}>
                          {vehicleConfig.label}
                        </h4>
                        <p className={styles.vehicleCardCapacity}>
                          Total capacity: {vehicleConfig.totalCapacity}{" "}
                          passengers
                        </p>
                      </div>
                      <div className={styles.vehicleCardPriceBlock}>
                        <span className={styles.vehicleCardPrice}>
                          ${dollars(vehicleConfig.totalCents)}
                        </span>
                        <span className={styles.vehicleCardPriceSub}>
                          flat rate
                        </span>
                      </div>
                    </div>


                    {vehicleConfig.isMultiVehicle && (
                      <>
                        <div className={styles.vehicleBreakdown}>
                          {vehicleConfig.parts.map((part) => (
                            <div
                              key={part.vehicle.id}
                              className={styles.breakdownRow}
                            >
                              <span>
                                {part.count} ×{" "}
                                {vehicleLabel(part.vehicle, part.count)}
                              </span>
                              <span>
                                $
                                {(
                                  (part.count * part.vehicle.baseFareCents) /
                                  100
                                ).toLocaleString("en-US")}
                              </span>
                            </div>
                          ))}
                          <div
                            className={`${styles.breakdownRow} ${styles.breakdownTotal}`}
                          >
                            <span>Total</span>
                            <span>
                              ${dollars(vehicleConfig.totalCents)}
                            </span>
                          </div>
                        </div>
                        <p className={styles.vehicleCardMultiNote}>
                          ✦ All vehicles dispatched together and arrive at the
                          same time.
                        </p>
                      </>
                    )}

                    <button
                      type='button'
                      className={styles.vehicleCardEditBtn}
                      onClick={() => setStep(1)}
                    >
                      ← Change passenger count
                    </button>
                  </div>

                  <div className={styles.flightInfoSection}>
                    <div
                      className={styles.flightInfoFields}
                      style={{ padding: "1.25rem" }}
                    >
                      <div
                        className='cardTitle h5'
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                        }}
                      >
                        <span>✈️</span> Flight Information{" "}
                        <span style={{ fontWeight: 400, opacity: 0.7 }}>
                          (optional)
                        </span>
                      </div>
                      <p className='miniNote' style={{ marginBottom: 4 }}>
                        {isAirportPickup
                          ? "Give us your flight details and we'll monitor for delays — adjusting your pickup automatically at no charge."
                          : "Providing your departure flight helps your driver drop you at the right terminal."}
                      </p>

                      <FlightLookupInput
                        flightNumber={flightNumber}
                        flightDate={pickupAtDate}
                        airportLeg={isAirportPickup ? "PICKUP" : "DROPOFF"}
                        onFlightNumberChange={(val) =>
                          setValue("flightNumber", val, { shouldDirty: true })
                        }
                        onFlightFound={(data) => {
                          if (data.airline)
                            setValue("flightAirline", data.airline, {
                              shouldDirty: true,
                            });
                          if (data.terminal)
                            setValue("flightTerminal", data.terminal, {
                              shouldDirty: true,
                            });
                          if (data.scheduledDate)
                            setValue(
                              "flightScheduledAtDate",
                              data.scheduledDate,
                              { shouldDirty: true },
                            );
                          if (data.scheduledTime)
                            setValue(
                              "flightScheduledAtTime",
                              data.scheduledTime,
                              { shouldDirty: true },
                            );
                        }}
                      />

                      <div className={styles.fieldRow}>
                        <div style={{ display: "grid", gap: 8 }}>
                          <label className='cardTitle h5'>
                            {isAirportPickup
                              ? "Arrival date"
                              : "Departure date"}
                          </label>
                          <DatePicker
                            value={flightScheduledAtDate}
                            onChange={(e) =>
                              setValue(
                                "flightScheduledAtDate",
                                e.target.value,
                                { shouldDirty: true },
                              )
                            }
                            className='input emptySmall'
                          />
                        </div>
                        <div style={{ display: "grid", gap: 8 }}>
                          <label className='cardTitle h5'>
                            {isAirportPickup
                              ? "Arrival time"
                              : "Departure time"}
                          </label>
                          <TimePicker
                            value={flightScheduledAtTime}
                            onChange={(e) =>
                              setValue(
                                "flightScheduledAtTime",
                                e.target.value,
                                { shouldDirty: true },
                              )
                            }
                            className='input emptySmall'
                          />
                        </div>
                      </div>

                      <div style={{ display: "grid", gap: 8 }}>
                        <label className='cardTitle h5'>
                          Terminal (optional)
                        </label>
                        <input
                          value={flightTerminal}
                          onChange={(e) =>
                            setValue("flightTerminal", e.target.value, {
                              shouldDirty: true,
                            })
                          }
                          className='input emptySmall'
                          placeholder='e.g. Terminal 4'
                        />
                      </div>
                    </div>
                  </div>

                  <div className={styles.bottomBtnContainer}>
                    <Button
                      type='button'
                      text='← Back: Trip Details'
                      btnType='blackReg'
                      onClick={() => setStep(1)}
                    />
                    <Button
                      type='button'
                      text='Next: Confirm →'
                      btnType='greenReg'
                      onClick={() => setStep(3)}
                    />
                  </div>
                </div>
              )}

              {/* ── STEP 3 ─────────────────────────────────────────── */}
              {step === 3 && (
                <div
                  className={styles.stepPane}
                  style={{ display: "grid", gap: 30 }}
                >
                  <h2 className='underline'>3. Confirm</h2>
                  <p className='subheading'>Review your trip and submit</p>

                  <div className='box'>
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>Route</span>
                      <span className={styles.summaryVal}>
                        {direction
                          ? directionLabel(direction as Direction)
                          : "—"}
                      </span>
                    </div>
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>Sedona address</span>
                      <span className={styles.summaryVal}>
                        {home?.address ?? "—"}
                      </span>
                    </div>
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>Pickup time</span>
                      <span className={styles.summaryVal}>
                        {pickupAtDate && pickupAtTime
                          ? `${pickupAtDate} @ ${pickupAtTime} (${companyTimezoneLabel})`
                          : "—"}
                      </span>
                    </div>
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>Passengers</span>
                      <span className={styles.summaryVal}>{passengers}</span>
                    </div>
                    {luggage > 0 && (
                      <div className={styles.summaryRow}>
                        <span className={styles.summaryKey}>Bags</span>
                        <span className={styles.summaryVal}>{luggage}</span>
                      </div>
                    )}
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>Phone</span>
                      <span className={styles.summaryVal}>
                        {isAuthed
                          ? formatPhone(contactPhone) || "—"
                          : formatPhone(guestPhone) || "—"}
                      </span>
                    </div>
                    {vehicleConfig && (
                      <div className={styles.summaryRow}>
                        <span className={styles.summaryKey}>
                          Vehicle{vehicleConfig.isMultiVehicle ? "s" : ""}
                        </span>
                        <span className={styles.summaryVal}>
                          {vehicleConfig.label}
                        </span>
                      </div>
                    )}
                    {hasFlightInfo && (
                      <>
                        <div
                          style={{
                            borderTop: "1px solid rgba(0,0,0,0.1)",
                            marginTop: 12,
                            paddingTop: 12,
                          }}
                        >
                          <div
                            className='cardTitle h6'
                            style={{ marginBottom: 8, opacity: 0.7 }}
                          >
                            ✈️ Flight Information
                          </div>
                        </div>
                        {flightAirline && (
                          <div className={styles.summaryRow}>
                            <span className={styles.summaryKey}>Airline</span>
                            <span className={styles.summaryVal}>
                              {flightAirline}
                            </span>
                          </div>
                        )}
                        {flightNumber && (
                          <div className={styles.summaryRow}>
                            <span className={styles.summaryKey}>Flight #</span>
                            <span className={styles.summaryVal}>
                              {flightNumber}
                            </span>
                          </div>
                        )}
                        {flightScheduledAtDate && (
                          <div className={styles.summaryRow}>
                            <span className={styles.summaryKey}>
                              {isAirportPickup ? "Arrival" : "Departure"}
                            </span>
                            <span className={styles.summaryVal}>
                              {flightScheduledAtDate}
                              {flightScheduledAtTime
                                ? ` @ ${flightScheduledAtTime}`
                                : ""}
                            </span>
                          </div>
                        )}
                        {flightTerminal && (
                          <div className={styles.summaryRow}>
                            <span className={styles.summaryKey}>Terminal</span>
                            <span className={styles.summaryVal}>
                              {flightTerminal}
                            </span>
                          </div>
                        )}
                      </>
                    )}
                    <div
                      style={{
                        borderTop: "1px solid rgba(0,0,0,0.1)",
                        marginTop: 12,
                        paddingTop: 12,
                      }}
                    />
                    <div className={styles.summaryRow}>
                      <span className={styles.summaryKey}>Flat-rate total</span>
                      <span
                        style={{
                          fontWeight: 900,
                          fontSize: "2.4rem",
                          letterSpacing: "-1px",
                          color: "var(--accent)",
                        }}
                      >
                        $
                        {vehicleConfig
                          ? dollars(vehicleConfig.totalCents)
                          : "—"}
                      </span>
                    </div>
                    <p className='miniNote' style={{ marginTop: 6 }}>
                      This is a flat-rate transfer. No surge pricing, no hidden
                      fees. Dispatch may confirm details within 24 hours.
                    </p>
                  </div>

                  {savedLegs.length > 0 && (
                    <div
                      className='box'
                      style={{ background: "rgba(0,0,0,0.02)" }}
                    >
                      <div
                        className='cardTitle h5'
                        style={{ marginBottom: 12 }}
                      >
                        <span style={{ marginRight: 10 }}>🗓️</span> Your trip (
                        {savedLegs.length + 1} rides)
                      </div>
                      {savedLegs.map((leg, idx) => (
                        <div key={leg.id} className={styles.savedLegRow}>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{ fontWeight: 600, fontSize: "1.4rem" }}
                            >
                              Ride {idx + 1}: {directionLabel(leg.direction)}
                            </div>
                            <div
                              style={{
                                fontSize: "1.3rem",
                                opacity: 0.7,
                                marginTop: 2,
                              }}
                            >
                              {leg.pickupAtDate} @ {leg.pickupAtTime} ·{" "}
                              {leg.vehicleConfigLabel}
                            </div>
                          </div>
                          <div className={styles.savedLegRight}>
                            <span
                              style={{ fontWeight: 700, fontSize: "1.4rem" }}
                            >
                              ${dollars(leg.estimateCents)}
                            </span>
                            <button
                              type='button'
                              onClick={() => setRemoveLegId(leg.id)}
                              title='Remove this ride'
                              className={styles.removeLegBtn}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                      <div className={styles.savedLegRow}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: "1.4rem" }}>
                            Ride {savedLegs.length + 1}:{" "}
                            {direction
                              ? directionLabel(direction as Direction)
                              : "—"}{" "}
                            <span style={{ fontWeight: 400, opacity: 0.7 }}>
                              (this ride)
                            </span>
                          </div>
                        </div>
                        <span
                          style={{
                            fontWeight: 700,
                            fontSize: "1.4rem",
                            flexShrink: 0,
                          }}
                        >
                          $
                          {vehicleConfig
                            ? dollars(vehicleConfig.totalCents)
                            : "—"}
                        </span>
                      </div>
                      <div className={styles.tripTotal}>
                        <span>Trip total estimate</span>
                        <span>${dollars(groupEstimateTotal)}</span>
                      </div>
                    </div>
                  )}

                  {!isAuthed ? (
                    <div id='sedona-field-contact' className={styles.sectionBox}>
                      <div style={{ display: "grid", gap: 10 }}>
                        <label className={labelCx(Boolean(errors.guestName))}>
                          Full name
                        </label>
                        <input
                          value={guestName}
                          onChange={(e) => {
                            setValue("guestName", e.target.value, {
                              shouldDirty: true,
                              shouldValidate: true,
                            });
                            clearErrors("guestName");
                          }}
                          className='input subheading'
                          placeholder='Your name'
                        />
                      </div>
                      <div className={styles.fieldRow}>
                        <div style={{ display: "grid", gap: 10 }}>
                          <label
                            className={labelCx(Boolean(errors.guestEmail))}
                          >
                            Email
                          </label>
                          <input
                            value={guestEmail}
                            onChange={(e) => {
                              setValue("guestEmail", e.target.value, {
                                shouldDirty: true,
                                shouldValidate: true,
                              });
                              clearErrors("guestEmail");
                            }}
                            className='input subheading'
                            placeholder='you@email.com'
                            inputMode='email'
                          />
                        </div>
                        <div style={{ display: "grid", gap: 10 }}>
                          <label
                            className={labelCx(Boolean(errors.guestPhone))}
                          >
                            Phone
                          </label>
                          <input
                            value={formatPhone(guestPhone) || ""}
                            onChange={(e) => {
                              const digits = e.target.value
                                .replace(/\D/g, "")
                                .slice(0, 10);
                              setValue("guestPhone", digits, {
                                shouldDirty: true,
                                shouldValidate: true,
                              });
                              clearErrors("guestPhone");
                            }}
                            className='input subheading'
                            placeholder='(602) 555-1234'
                            inputMode='tel'
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div id='sedona-field-contact' className={styles.sectionBox}>
                      <div style={{ display: "grid", gap: 8 }}>
                        <label
                          className={labelCx(Boolean(errors.contactPhone))}
                        >
                          Phone number for this trip
                        </label>
                        <input
                          value={formatPhone(contactPhone) || ""}
                          onChange={(e) => {
                            const digits = e.target.value
                              .replace(/\D/g, "")
                              .slice(0, 10);
                            setValue("contactPhone", digits, {
                              shouldDirty: true,
                              shouldValidate: true,
                            });
                            clearErrors("contactPhone");
                          }}
                          className='input subheading'
                          placeholder='(602) 555-1234'
                          inputMode='tel'
                        />
                        <p className='miniNote'>
                          Your driver will use this number to contact you.
                          {phoneWasPrefilled.current &&
                            contactPhone?.trim() && (
                              <span style={{ marginLeft: 6, fontWeight: 600 }}>
                                (already on file)
                              </span>
                            )}
                        </p>
                      </div>
                    </div>
                  )}

                  <div style={{ display: "grid", gap: 8 }}>
                    <div className='cardTitle h5'>
                      Special requests{" "}
                      <span style={{ fontWeight: 400, opacity: 0.7 }}>
                        (optional)
                      </span>
                    </div>
                    <textarea
                      value={watch("specialRequests")}
                      onChange={(e) =>
                        setValue("specialRequests", e.target.value, {
                          shouldDirty: true,
                        })
                      }
                      className='input subheading'
                      style={{ minHeight: 90 }}
                      placeholder='Child seat, accessibility needs, meet & greet, early arrival...'
                    />
                  </div>

                  <Button
                    type='button'
                    text='Add another ride to this trip'
                    btnType='greenii'
                    onClick={addAnotherRide}
                    plus
                  />
                  {savedLegs.length === 0 && (
                    <div
                      className='miniNote'
                      style={{ textAlign: "center", marginTop: -4 }}
                    >
                      Need rides on multiple days? Add them all here and submit
                      as one trip.
                    </div>
                  )}

                  <div className={styles.bottomBtnContainer}>
                    <Button
                      type='button'
                      text='← Back: Vehicle & Flight'
                      btnType='blackReg'
                      onClick={() => setStep(2)}
                    />
                    <Button
                      type='button'
                      text={
                        submitted
                          ? "Submitted"
                          : submitting
                            ? "Submitting..."
                            : isMultiLeg
                              ? `Submit ${savedLegs.length + 1} rides`
                              : "Submit request →"
                      }
                      btnType='greenReg'
                      onClick={handleSubmit}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </LayoutWrapper>

      <Modal isOpen={removeLegId !== null} onClose={() => setRemoveLegId(null)}>
        <div className={styles.modalContent}>
          <div className='cardTitle h5'>Remove this ride?</div>
          <p className='paragraph'>
            Are you sure you want to remove this ride from your trip?
            <br />
            <span className={styles.modalSubnote}>
              You can always add it back later.
            </span>
          </p>
          <div className={styles.modalActions}>
            <button
              type='button'
              className='secondaryBtn'
              onClick={() => setRemoveLegId(null)}
            >
              Cancel
            </button>
            <button
              type='button'
              className='primaryBtn'
              style={{ background: "rgba(180,0,0,0.85)" }}
              onClick={confirmRemoveLeg}
            >
              Yes, remove ride
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
