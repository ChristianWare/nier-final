/* eslint-disable react-hooks/exhaustive-deps */
/* eslint-disable @typescript-eslint/no-unused-vars */
/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import type { LinkPrefill } from "@/lib/booking/linkPrefill";
import styles from "./BookingWizard.module.css";
import DiscountCodeField, { type AppliedDiscount } from "./DiscountCodeField";
import discountStyles from "./DiscountCodeField.module.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import RoutePicker, {
  RoutePickerPlace,
  RoutePickerValue,
} from "@/components/BookingPage/RoutePicker/RoutePicker";
import { createBookingRequest } from "../../../../actions/bookings/createBookingRequest";
import {
  createTripGroupBooking,
  type CreateTripGroupInput,
} from "../../../../actions/bookings/createTripGroupBooking";
import LayoutWrapper from "@/components/shared/LayoutWrapper";
import Grid2 from "../Grid2/Grid2";
import BookingWizardChecklist from "../BookingWizardChecklist/BookingWizardChecklist";
import SummaryRow from "../SummaryRow/SummaryRow";
import BookingDateTimeWithBlackouts from "@/components/BookingPage/BookingDateTimeWithBlackouts/BookingDateTimeWithBlackouts";
import { useSession } from "next-auth/react";
import { Controller, useForm } from "react-hook-form";
import {
  calcQuoteCents,
  STOP_WAIT_TIME_MINUTES,
} from "@/lib/pricing/calcQuote";
import AddonPicker from "@/components/BookingPage/AddonPicker/AddonPicker";
import {
  scrollToFirstError,
  scrollToSection,
} from "@/lib/booking/scrollToFirstError";
import {
  addonLineLabel,
  addonsTotalCents,
  priceAddons,
  stopFeeCentsOf,
  type AddonPick,
  type ServiceAddonInfo,
} from "@/lib/booking/addons";
import { ServicePricingStrategy } from "@prisma/client";
import FlightLookupInput from "../FlightLookupInput/FlightLookupInput";
import AirlineSelect from "@/components/BookingPage/AirlineSelect/AirlineSelect";
import { extractIataFromFlightNumber } from "@/lib/flight/airlineList";
import WizardTabs from "./WizardTabs";
import Modal from "@/components/shared/Modal/Modal";
import { localToUtcIso, isPickupTooSoon } from "@/lib/timezone";
import { useDirtyForm } from "@/components/shared/DirtyFormProvider/DirtyFormProvider";
import Button from "@/components/shared/Button/Button";
import FlightTracker from "@/components/shared/FlightTracker/FlightTracker";
import {
  BOOKING_LEAD_MINUTES,
  LEAD_TIME_MESSAGE,
  HOURLY_MIN_HOURS,
  HOURLY_MIN_LABEL,
  hoursRequestedError,
  billableHours as billableHoursFor,
  formatUsd,
  CANCELLATION_POLICY,
  CANCELLATION_POLICY_DETAIL,
  classifyServices,
  rideKindOf,
  returnKindOf,
  includedFor,
  type RideKind,
} from "@/lib/booking/rules";

type PricingStrategy = "POINT_TO_POINT" | "HOURLY" | "FLAT";
type AirportLeg = "NONE" | "PICKUP" | "DROPOFF";

type AirportDTO = {
  id: string;
  name: string;
  iata: string;
  address: string;
  placeId: string | null;
  lat: any | null;
  lng: any | null;
};

type ServiceTypeDTO = {
  id: string;
  name: string;
  slug: string;
  pricingStrategy: PricingStrategy;
  minFareCents: number;
  baseFeeCents: number;
  perMileCents: number;
  perMinuteCents: number;
  perHourCents: number;
  minHours: number;
  active: boolean;
  sortOrder: number;
  airportLeg: AirportLeg;
  airports: AirportDTO[];
  fees: {
    id: string;
    label: string;
    amountCents: number;
  }[];
  /** Add-ons customers can choose, and the extra-stop price. */
  addons?: ServiceAddonInfo[];
};

type VehicleDTO = {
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

type FormValues = {
  serviceTypeId: string;
  pickupAtDate: string;
  pickupAtTime: string;
  passengers: number;
  luggage: number;
  pickupAirportId: string;
  dropoffAirportId: string;
  hoursRequested: number;
  route: RoutePickerValue | null;
  vehicleId: string;
  specialRequests: string;
  flightAirline: string;
  flightNumber: string;
  flightScheduledAtDate: string;
  flightScheduledAtTime: string;
  flightTerminal: string;
  flightGate: string;
  guestName: string;
  guestEmail: string;
  guestPhone: string;
  contactPhone: string;
  eventType: string;
};

/** A completed leg stored in state before group submission */
type SavedLeg = {
  id: string;
  serviceTypeId: string;
  serviceName: string;
  vehicleId: string;
  vehicleName: string;
  pickupAt: string;
  pickupAtDate: string;
  pickupAtTime: string;
  passengers: number;
  luggage: number;
  pickupAddress: string;
  pickupPlaceId: string | null;
  pickupLat: number | null;
  pickupLng: number | null;
  dropoffAddress: string;
  dropoffPlaceId: string | null;
  dropoffLat: number | null;
  dropoffLng: number | null;
  stops: StopInput[];
  distanceMiles: number | null;
  durationMinutes: number | null;
  hoursRequested: number | null;
  specialRequests: string | null;
  flightAirline: string | null;
  flightNumber: string | null;
  flightScheduledAt: string | null;
  flightTerminal: string | null;
  flightGate: string | null;
  eventType: string | null;
  estimateCents: number;
  callForPricing: boolean;
  contactPhone: string | null;
  /** Add-ons chosen for this ride. */
  addons: AddonPick[];
};

type StopInput = {
  address: string;
  placeId?: string | null;
  lat?: number | null;
  lng?: number | null;
};

function centsToUsd(cents: number) {
  return (cents / 100).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** Format a phone string as (XXX) XXX-XXXX if 10 digits */
function formatPhone(raw: string | null | undefined): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 11 && digits.startsWith("1")) {
    return `(${digits.slice(1, 4)}) ${digits.slice(4, 7)}-${digits.slice(7)}`;
  }
  return raw;
}

function isValidEmail(v: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}

function toNumber(v: any): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function normPlace(p: RoutePickerPlace | null | undefined) {
  if (!p) return null;
  return {
    address: String(p.address ?? ""),
    placeId: p.placeId ? String(p.placeId) : null,
    lat: toNumber(p.location?.lat ?? null),
    lng: toNumber(p.location?.lng ?? null),
  };
}

function routeEquals(a: RoutePickerValue | null, b: RoutePickerValue | null) {
  if (a === b) return true;
  if (!a && !b) return true;
  if (!a || !b) return false;
  const ap = normPlace(a.pickup);
  const ad = normPlace(a.dropoff);
  const bp = normPlace(b.pickup);
  const bd = normPlace(b.dropoff);
  const milesA = toNumber(a.miles ?? a.distanceMiles ?? null);
  const minsA = toNumber(a.minutes ?? a.durationMinutes ?? null);
  const milesB = toNumber(b.miles ?? b.distanceMiles ?? null);
  const minsB = toNumber(b.minutes ?? b.durationMinutes ?? null);
  return (
    JSON.stringify(ap) === JSON.stringify(bp) &&
    JSON.stringify(ad) === JSON.stringify(bd) &&
    milesA === milesB &&
    minsA === minsB
  );
}

function toStrategy(s: PricingStrategy): ServicePricingStrategy {
  if (s === "POINT_TO_POINT") return ServicePricingStrategy.POINT_TO_POINT;
  if (s === "HOURLY") return ServicePricingStrategy.HOURLY;
  return ServicePricingStrategy.FLAT;
}

function routeMiles(v: RoutePickerValue | null): number {
  return Math.max(0, toNumber(v?.miles ?? v?.distanceMiles ?? null) ?? 0);
}

function routeMinutes(v: RoutePickerValue | null): number {
  return Math.max(0, toNumber(v?.minutes ?? v?.durationMinutes ?? null) ?? 0);
}

/** Truncate an address for display in the checklist */
function shortAddress(addr: string | null | undefined, maxLen = 35): string {
  if (!addr) return "";
  return addr.length > maxLen ? addr.slice(0, maxLen) + "…" : addr;
}

/** Validate a US phone number — must be 10 digits, not obviously fake */
function isValidPhone(raw: string | null | undefined): boolean | string {
  if (!raw) return "Please enter a phone number.";
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 10) return "Phone number must be 10 digits.";
  if (digits.length > 10) return "Phone number must be 10 digits.";
  // Block 555 numbers
  if (digits.slice(3, 6) === "555") return "Please enter a real phone number.";
  // Block all same digit (e.g. 0000000000, 1111111111)
  if (/^(\d)\1{9}$/.test(digits)) return "Please enter a real phone number.";
  // Block sequential (1234567890)
  if (digits === "1234567890") return "Please enter a real phone number.";
  return true;
}

export default function BookingWizard({
  serviceTypes,
  vehicles,
  userPhone,
  companyTimezone,
  companyTimezoneLabel,
  initialDiscountCode,
  initialPrefill,
}: {
  /** From a share link (/book?code=…). */
  initialDiscountCode?: string;
  /** From a link like /book?trip=from-airport&airport=PHX. */
  initialPrefill?: LinkPrefill;
  serviceTypes: ServiceTypeDTO[];
  vehicles: VehicleDTO[];
  userPhone?: string | null;
  companyTimezone: string;
  companyTimezoneLabel: string;
}) {
  const router = useRouter();
  const { data: session } = useSession();
  const isAuthed = Boolean(session?.user);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [discount, setDiscount] = useState<AppliedDiscount | null>(null);
  const [savedLegs, setSavedLegs] = useState<SavedLeg[]>([]);
  const [removeLegId, setRemoveLegId] = useState<string | null>(null);
  const [flightDepIata, setFlightDepIata] = useState<string | null>(null);
  const [flightArrIata, setFlightArrIata] = useState<string | null>(null);
  const [prefillKey, setPrefillKey] = useState(0);

  const prefillDataRef = useRef<{
    pickup?: string;
    dropoff?: string;
    flightNumber?: string;
    airportRoute?: RoutePickerValue;
    regularRoute?: RoutePickerValue;
  }>({});

  const services = useMemo<ServiceTypeDTO[]>(
    () => serviceTypes ?? [],
    [serviceTypes],
  );
  const vehicleOptions = useMemo<VehicleDTO[]>(
    () => vehicles ?? [],
    [vehicles],
  );
  const hasNoServices = services.length === 0;

  // Which service is the airport pickup / drop-off / one-way, for the
  // one-tap return ride.
  const classified = useMemo(() => classifyServices(services), [services]);
  // Add-ons chosen for this ride (Meet & Greet…), from the service.
  const [addonPicks, setAddonPicks] = useState<AddonPick[]>([]);

  const pickupInputRef = useRef<HTMLInputElement | null>(null);
  const dropoffInputRef = useRef<HTMLInputElement | null>(null);
  const phoneWasPrefilled = useRef(Boolean(userPhone?.trim()));

  const {
    control,
    register,
    watch,
    setValue,
    getValues,
    getFieldState,
    clearErrors,
    trigger,
    formState: { errors },
  } = useForm<FormValues>({
    mode: "onTouched",
    defaultValues: {
      serviceTypeId: "",
      pickupAtDate: "",
      pickupAtTime: "",
      passengers: 0,
      luggage: 0,
      pickupAirportId: "",
      dropoffAirportId: "",
      hoursRequested: 2,
      route: null,
      vehicleId: "",
      eventType: "",
      specialRequests: "",
      flightAirline: "",
      flightNumber: "",
      flightScheduledAtDate: "",
      flightScheduledAtTime: "",
      flightTerminal: "",
      flightGate: "",
      guestName: "",
      guestEmail: "",
      guestPhone: "",
      contactPhone: userPhone ?? "",
    },
  });

  const serviceTypeId = watch("serviceTypeId");
  const pickupAtDate = watch("pickupAtDate");
  const pickupAtTime = watch("pickupAtTime");

  const pickupTooSoon = useMemo(() => {
    if (!pickupAtDate || !pickupAtTime) return false;
    return isPickupTooSoon(
      pickupAtDate,
      pickupAtTime,
      companyTimezone,
      BOOKING_LEAD_MINUTES,
    );
  }, [pickupAtDate, pickupAtTime, companyTimezone]);

  const passengers = watch("passengers");
  const luggage = watch("luggage");
  const hoursRequested = watch("hoursRequested");
  const route = watch("route");
  const vehicleId = watch("vehicleId");
  const guestName = watch("guestName");
  const guestEmail = watch("guestEmail");
  const guestPhone = watch("guestPhone");
  const pickupAirportId = watch("pickupAirportId");
  const dropoffAirportId = watch("dropoffAirportId");
  const flightAirline = watch("flightAirline");
  const flightNumber = watch("flightNumber");
  const flightScheduledAtDate = watch("flightScheduledAtDate");
  const flightScheduledAtTime = watch("flightScheduledAtTime");
  const flightTerminal = watch("flightTerminal");
  const flightGate = watch("flightGate");

  // ─── Dirty form tracking (navigation guard) ───
  const wizardHasInput = Boolean(
    serviceTypeId ||
    pickupAtDate ||
    pickupAtTime ||
    vehicleId ||
    route?.pickup ||
    route?.dropoff ||
    savedLegs.length > 0 ||
    guestName?.trim() ||
    guestEmail?.trim() ||
    guestPhone?.trim(),
  );
  useDirtyForm("booking-wizard", wizardHasInput && !submitted);

  const selectedService = useMemo(() => {
    if (!serviceTypeId) return null;
    return services.find((s) => s.id === serviceTypeId) ?? null;
  }, [services, serviceTypeId]);

  const selectedVehicle = useMemo(
    () => vehicleOptions.find((v) => v.id === vehicleId) ?? null,
    [vehicleOptions, vehicleId],
  );

  // Extra stops and add-ons come from the service's settings in the admin.
  const stopFeeCents = stopFeeCentsOf(selectedService?.addons);
  const addonLines = useMemo(
    () => priceAddons(selectedService?.addons, addonPicks).lines,
    [selectedService?.addons, addonPicks],
  );
  const addonsCents = addonsTotalCents(addonLines);
  const stopsCents = (route?.stops?.length ?? 0) * (stopFeeCents ?? 0);
  const stopPriceLabel = `+${formatUsd(stopFeeCents ?? 0)} per stop`;

  // A new service: keep only the add-ons it offers, and drop extra stops if
  // it doesn't take them.
  useEffect(() => {
    const offered = new Set((selectedService?.addons ?? []).map((a) => a.id));
    setAddonPicks((prev) => {
      const next = prev.filter((p) => offered.has(p.serviceAddonId));
      return next.length === prev.length ? prev : next;
    });
    if (selectedService && stopFeeCentsOf(selectedService.addons) == null) {
      const r = getValues("route");
      if (r && (r.stops?.length ?? 0) > 0) {
        setValue(
          "route",
          {
            ...r,
            stops: [],
            miles: null,
            minutes: null,
            distanceMiles: null,
            durationMinutes: null,
          },
          { shouldDirty: true },
        );
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedService?.id]);

  const filteredVehicles = useMemo(() => {
    if (passengers <= 0) return vehicleOptions;
    return vehicleOptions.filter((v) => v.capacity >= passengers);
  }, [vehicleOptions, passengers]);

  const BOOKING_PREFILL_KEY = "booking_prefill";
  const initialPrefillRef = useRef(initialPrefill);

  useEffect(() => {
    try {
      // The home page's quote widget, or a link from another page.
      const raw = sessionStorage.getItem(BOOKING_PREFILL_KEY);
      if (raw) sessionStorage.removeItem(BOOKING_PREFILL_KEY);
      if (!raw && !initialPrefillRef.current) return;

      const prefill = (raw ? JSON.parse(raw) : initialPrefillRef.current) as {
        serviceTypeId?: string;
        pickupAtDate?: string;
        pickupAtTime?: string;
        passengers?: number;
        luggage?: number;
        route?:
          | import("@/components/BookingPage/RoutePicker/RoutePicker").RoutePickerValue
          | null;
        pickupAirportId?: string;
        dropoffAirportId?: string;
        flightNumber?: string;
        flightScheduledAtDate?: string;
        hoursRequested?: number;
        /** "Ride again" from the dashboard: the same vehicle category. */
        vehicleId?: string;
        startStep?: 1 | 2;
      };

      if (prefill.serviceTypeId) {
        setValue("serviceTypeId", prefill.serviceTypeId, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      if (prefill.pickupAtDate) {
        setValue("pickupAtDate", prefill.pickupAtDate, { shouldDirty: true });
      }
      if (prefill.pickupAtTime) {
        setValue("pickupAtTime", prefill.pickupAtTime, { shouldDirty: true });
      }
      if (prefill.passengers != null && prefill.passengers > 0) {
        setValue("passengers", prefill.passengers, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      if (prefill.luggage != null && prefill.luggage >= 0) {
        setValue("luggage", prefill.luggage, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }

      if (
        prefill.hoursRequested != null &&
        prefill.hoursRequested >= HOURLY_MIN_HOURS
      ) {
        setValue("hoursRequested", prefill.hoursRequested, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      if (prefill.route?.pickup?.location || prefill.route?.dropoff?.location) {
        setValue("route", prefill.route, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }
      if (prefill.pickupAirportId) {
        setValue("pickupAirportId", prefill.pickupAirportId, {
          shouldDirty: true,
        });
      }
      if (prefill.dropoffAirportId) {
        setValue("dropoffAirportId", prefill.dropoffAirportId, {
          shouldDirty: true,
        });
      }
      if (prefill.flightNumber) {
        setValue("flightNumber", prefill.flightNumber, { shouldDirty: true });
      }
      if (
        prefill.vehicleId &&
        vehicles.some((v) => v.id === prefill.vehicleId)
      ) {
        setValue("vehicleId", prefill.vehicleId, { shouldDirty: true });
      }
      if (prefill.flightScheduledAtDate) {
        setValue("flightScheduledAtDate", prefill.flightScheduledAtDate, {
          shouldDirty: true,
        });
      }

      prefillDataRef.current = {
        pickup: prefill.route?.pickup?.address || undefined,
        dropoff: prefill.route?.dropoff?.address || undefined,
        flightNumber: prefill.flightNumber || undefined,
        regularRoute:
          (prefill.route?.pickup?.location ||
            prefill.route?.dropoff?.location) &&
          !prefill.pickupAirportId &&
          !prefill.dropoffAirportId
            ? (prefill.route as RoutePickerValue)
            : undefined,
      };

      setTimeout(() => setPrefillKey((k) => k + 1), 0);

      if (prefill.pickupAirportId || prefill.dropoffAirportId) {
        const svc = services.find((s) => s.id === prefill.serviceTypeId);
        const prefillAirports = svc?.airports ?? [];

        const makeAirportPlace = (
          airportId: string,
        ): RoutePickerPlace | null => {
          const airport = prefillAirports.find((a) => a.id === airportId);
          if (!airport) return null;
          const lat = toNumber(airport.lat);
          const lng = toNumber(airport.lng);
          if (lat == null || lng == null) return null;
          return {
            address: airport.address,
            placeId: airport.placeId ?? airport.id,
            location: { lat, lng },
          };
        };

        const prev = getValues("route");
        const newPickup = prefill.pickupAirportId
          ? makeAirportPlace(prefill.pickupAirportId)
          : (prev?.pickup ?? null);
        const newDropoff = prefill.dropoffAirportId
          ? makeAirportPlace(prefill.dropoffAirportId)
          : (prev?.dropoff ?? null);

        if (newPickup || newDropoff) {
          const airportRoute: RoutePickerValue = {
            pickup: newPickup,
            dropoff: newDropoff,
            stops: [],
            miles: null,
            minutes: null,
            distanceMiles: null,
            durationMinutes: null,
          };
          // Store so the post-prefillKey effect can re-apply it after RoutePicker remounts
          prefillDataRef.current.airportRoute = airportRoute;
          setValue("route", airportRoute, {
            shouldDirty: true,
            shouldValidate: true,
          });
        }
      }

      setStep(prefill.startStep === 2 ? 2 : 1);
    } catch {}
  }, []);

  useEffect(() => {
    if (prefillKey === 0) return;
    const { pickup, dropoff, airportRoute, regularRoute } =
      prefillDataRef.current;
    if (pickup && pickupInputRef.current) {
      pickupInputRef.current.value = pickup;
    }
    if (dropoff && dropoffInputRef.current) {
      dropoffInputRef.current.value = dropoff;
    }
    if (airportRoute) {
      setValue("route", airportRoute, {
        shouldDirty: true,
        shouldValidate: true,
      });
    } else if (regularRoute) {
      // Delay needed — RoutePicker fires onChange(null) on remount after this
      // effect runs, overwriting the value. The timeout lets that fire first.
      setTimeout(() => {
        setValue("route", regularRoute, {
          shouldDirty: true,
          shouldValidate: true,
        });
      }, 100);
    }
  }, [prefillKey]);

  useEffect(() => {
    if (!vehicleId) return;
    const selected = vehicleOptions.find((v) => v.id === vehicleId);
    if (selected && passengers > 0 && selected.capacity < passengers) {
      setValue("vehicleId", "", { shouldDirty: true });
    }
  }, [passengers, vehicleId, vehicleOptions, setValue]);

  const serviceAirports = selectedService?.airports ?? [];
  const usesPickupAirport = selectedService?.airportLeg === "PICKUP";
  const usesDropoffAirport = selectedService?.airportLeg === "DROPOFF";
  const isAirportService = usesPickupAirport || usesDropoffAirport;
  const rideKind: RideKind = rideKindOf(selectedService);

  // Services with a single airport: select it, so there's nothing to tap.
  useEffect(() => {
    if (usesPickupAirport && serviceAirports.length === 1 && !pickupAirportId) {
      const id = serviceAirports[0].id;
      setValue("pickupAirportId", id, { shouldDirty: true });
      applyAirportToRoute("pickup", id);
    }
    if (
      usesDropoffAirport &&
      serviceAirports.length === 1 &&
      !dropoffAirportId
    ) {
      const id = serviceAirports[0].id;
      setValue("dropoffAirportId", id, { shouldDirty: true });
      applyAirportToRoute("dropoff", id);
    }
  }, [
    serviceTypeId,
    usesPickupAirport,
    usesDropoffAirport,
    serviceAirports.length,
  ]);

  useEffect(() => {
    register("serviceTypeId", { required: "Please select a service." });
    register("pickupAtDate", { required: "Please choose a pickup date." });
    register("pickupAtTime", { required: "Please choose a pickup time." });
    register("passengers", {
      valueAsNumber: true,
      required: "Passengers is required.",
      min: { value: 1, message: "Passengers must be at least 1." },
    });
    register("luggage", {
      valueAsNumber: true,
      required: "Luggage is required.",
      min: { value: 0, message: "Luggage cannot be negative." },
    });
    register("pickupAirportId", {
      validate: (v) =>
        usesPickupAirport
          ? v
            ? true
            : "Please choose a pickup airport."
          : true,
    });
    register("dropoffAirportId", {
      validate: (v) =>
        usesDropoffAirport
          ? v
            ? true
            : "Please choose a dropoff airport."
          : true,
    });
    register("hoursRequested", {
      valueAsNumber: true,
      validate: (v) => {
        if (selectedService?.pricingStrategy !== "HOURLY") return true;
        // Same rule as every other form and the server (lib/booking/rules).
        return hoursRequestedError(v) ?? true;
      },
    });
    register("vehicleId", { required: "Please choose a vehicle category." });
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
      validate: (v) => {
        if (isAuthed) return true;
        return isValidPhone(v);
      },
    });
    register("contactPhone", {
      validate: (v) => {
        if (!isAuthed) return true;
        return isValidPhone(v);
      },
    });
    register("flightAirline");
    register("flightNumber");
    register("flightScheduledAtDate");
    register("flightScheduledAtTime");
    register("flightTerminal");
    register("flightGate");
  }, [
    register,
    usesPickupAirport,
    usesDropoffAirport,
    selectedService?.pricingStrategy,
    isAuthed,
  ]);

  const pickupLabelRed =
    Boolean(errors.route) && !route?.pickup && !usesPickupAirport;
  const dropoffLabelRed =
    Boolean(errors.route) && !route?.dropoff && !usesDropoffAirport;
  const minHours =
    selectedService?.pricingStrategy === "HOURLY"
      ? (selectedVehicle?.minHours ?? 0)
      : 0;
  const billableHours =
    selectedService?.pricingStrategy === "HOURLY"
      ? billableHoursFor(hoursRequested, minHours)
      : null;
  const distanceMiles = routeMiles(route);
  const durationMinutes = routeMinutes(route);

  const estimateCents = useMemo(() => {
    if (!selectedService) return 0;

    const stopCount = route?.stops?.length ?? 0;

    const feesForQuote = (selectedService.fees ?? []).map((f) => ({
      label: f.label,
      amountCents: f.amountCents,
    }));

    const quote = calcQuoteCents({
      pricingStrategy: toStrategy(selectedService.pricingStrategy),
      distanceMiles:
        selectedService.pricingStrategy === "POINT_TO_POINT"
          ? distanceMiles
          : null,
      durationMinutes:
        selectedService.pricingStrategy === "POINT_TO_POINT"
          ? durationMinutes
          : null,
      hoursRequested:
        selectedService.pricingStrategy === "HOURLY" ? hoursRequested : null,
      stopCount,
      stopFeeCents: stopFeeCents ?? 0,
      addonsCents,
      fees: feesForQuote,
      vehicleMinHours: selectedVehicle?.minHours ?? 0,
      serviceMinHours: selectedService.minHours ?? 0,
      serviceMinFareCents: selectedService.minFareCents,
      serviceBaseFeeCents: selectedService.baseFeeCents,
      servicePerMileCents: selectedService.perMileCents,
      servicePerMinuteCents: selectedService.perMinuteCents,
      servicePerHourCents: selectedService.perHourCents,
      vehicleBaseFareCents: selectedVehicle?.baseFareCents ?? 0,
      vehiclePerMileCents: selectedVehicle?.perMileCents ?? 0,
      vehiclePerMinuteCents: selectedVehicle?.perMinuteCents ?? 0,
      vehiclePerHourCents: selectedVehicle?.perHourCents ?? 0,
    });
    return quote.totalCents;
  }, [
    selectedService,
    selectedVehicle,
    distanceMiles,
    durationMinutes,
    hoursRequested,
    route?.stops?.length,
    stopFeeCents,
    addonsCents,
  ]);

  // ─── Multi-leg helpers ───
  const isMultiLeg = savedLegs.length > 0;
  const savedLegsTotal = savedLegs.reduce((sum, l) => sum + l.estimateCents, 0);
  const groupEstimateTotal = savedLegsTotal + estimateCents;

  // Discount code: the rides it would come off. Each estimate includes the
  // service's fees, which a code never comes off.
  const feesOf = (serviceId: string) =>
    (serviceTypes.find((st) => st.id === serviceId)?.fees ?? []).reduce(
      (sum, f) => sum + f.amountCents,
      0,
    );
  const discountRides = [
    ...savedLegs.map((l) => ({
      pickupAt: l.pickupAt,
      fareCents: l.callForPricing ? 0 : l.estimateCents,
      feesCents: feesOf(l.serviceTypeId),
    })),
    ...(selectedService &&
    pickupAtDate &&
    pickupAtTime &&
    !selectedVehicle?.callForPricing
      ? [
          {
            pickupAt: localToUtcIso(
              pickupAtDate,
              pickupAtTime,
              companyTimezone,
            ),
            fareCents: estimateCents,
            feesCents: feesOf(selectedService.id),
          },
        ]
      : []),
  ];
  const discountKey = JSON.stringify(discountRides);
  const activeDiscount =
    discount && discount.key === discountKey ? discount : null;
  const guestPhoneForDiscount = watch("guestPhone");

  const wizardTopRef = useRef<HTMLDivElement | null>(null);
  const didMountRef = useRef(false);

  useEffect(() => {
    if (!didMountRef.current) {
      didMountRef.current = true;
      return;
    }
    wizardTopRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }, [step]);

  function labelCx(hasError: boolean) {
    return `cardTitle h5${hasError ? " redBorder" : ""}`;
  }

  function firstErrorMessage(): string {
    // In the order they appear on the page, so the message names the field
    // the page scrolls to.
    const order: (keyof FormValues)[] = [
      "serviceTypeId",
      "pickupAirportId",
      "route",
      "dropoffAirportId",
      "pickupAtDate",
      "pickupAtTime",
      "passengers",
      "luggage",
      "hoursRequested",
      "vehicleId",
      "guestName",
      "guestEmail",
      "guestPhone",
      "contactPhone",
    ];
    for (const k of order) {
      const err = (errors as any)?.[k];
      if (err?.message) return String(err.message);
    }
    return "Please fix the highlighted fields.";
  }

  function firstErrorMessageFrom(fields: (keyof FormValues)[]) {
    for (const k of fields) {
      const st = getFieldState(k as any);
      if (st.error?.message) return String(st.error.message);
    }
    return "Please complete the highlighted fields.";
  }

  function applyAirportToRoute(side: "pickup" | "dropoff", airportId: string) {
    const a = serviceAirports.find((x) => x.id === airportId) ?? null;
    if (!a) {
      const prev = getValues("route");
      const prevPickup = prev?.pickup ?? null;
      const prevDropoff = prev?.dropoff ?? null;
      const next: RoutePickerValue = {
        pickup: side === "pickup" ? null : prevPickup,
        dropoff: side === "dropoff" ? null : prevDropoff,
        stops: [],
        miles: null,
        minutes: null,
        distanceMiles: null,
        durationMinutes: null,
      };
      setValue("route", next.pickup || next.dropoff ? next : null, {
        shouldDirty: true,
        shouldValidate: true,
      });
      return;
    }
    const lat = toNumber(a.lat);
    const lng = toNumber(a.lng);
    if (lat == null || lng == null) {
      toast.error(
        "That airport is missing coordinates. Edit the airport and choose an address suggestion so we can save its location.",
      );
      return;
    }
    const place: RoutePickerPlace = {
      address: a.address,
      placeId: a.placeId ?? a.id,
      location: { lat, lng },
    };
    const prev = getValues("route");
    const prevPickup = prev?.pickup ?? null;
    const prevDropoff = prev?.dropoff ?? null;
    const next: RoutePickerValue = {
      pickup: side === "pickup" ? place : prevPickup,
      dropoff: side === "dropoff" ? place : prevDropoff,
      stops: [],
      miles: null,
      minutes: null,
      distanceMiles: null,
      durationMinutes: null,
    };
    setValue("route", next, { shouldDirty: true, shouldValidate: true });
  }

  async function goStep2() {
    if (pickupTooSoon) {
      toast.error(LEAD_TIME_MESSAGE);
      scrollToSection("wizard-field-datetime");
      return;
    }
    if (
      selectedService &&
      selectedService.airportLeg !== "NONE" &&
      serviceAirports.length === 0
    ) {
      toast.error(
        "This airport service isn't configured yet (no airports assigned).",
      );
      return;
    }
    // In the order they appear on the page (see firstErrorMessage).
    const fields: (keyof FormValues)[] = ["serviceTypeId"];
    if (usesPickupAirport) fields.push("pickupAirportId");
    fields.push("route");
    if (usesDropoffAirport) fields.push("dropoffAirportId");
    fields.push("pickupAtDate", "pickupAtTime", "passengers", "luggage");
    if (selectedService?.pricingStrategy === "HOURLY")
      fields.push("hoursRequested");
    const ok = await trigger(fields, { shouldFocus: false });
    if (!ok) {
      toast.error(firstErrorMessageFrom(fields));
      // A route with both ends but no distance has no outlined box: take
      // the customer to the route itself.
      const firstBad = fields.find((k) => getFieldState(k as any).error);
      const r = getValues("route");
      if (firstBad === "route" && r?.pickup && r?.dropoff)
        scrollToSection("wizard-field-pickup");
      else scrollToFirstError();
      return;
    }
    setStep(2);
  }

  async function goStep3() {
    const ok = await trigger(["vehicleId"], { shouldFocus: false });
    if (!ok) {
      toast.error(firstErrorMessage());
      scrollToSection("wizard-field-vehicle");
      return;
    }
    setStep(3);
  }

  /** The customer's special requests (add-ons are sent on their own). */
  function specialRequestsFor(v: FormValues): string | null {
    return v.specialRequests?.trim() || null;
  }

  /** Save current leg to the savedLegs array and reset wizard to step 1 */
  async function addAnotherRide() {
    const saved = await saveCurrentLeg();
    if (!saved) return;
    toast.success(`Ride ${saved.count} added to your trip!`);
    setStep(1);
  }

  /**
   * One-tap return trip (airport rides): saves this ride, then starts the
   * next one with the addresses swapped and the same vehicle and party. An
   * airport pickup comes back as an airport drop-off with the same airport.
   * Only the date and time are left to pick.
   */
  async function addReturnRide() {
    const v = getValues();
    const outbound = v.route;
    const outboundService = selectedService;
    const outboundKind = rideKind;
    const keep = {
      vehicleId: v.vehicleId,
      passengers: v.passengers,
      luggage: v.luggage,
      pickupAirportId: v.pickupAirportId,
      dropoffAirportId: v.dropoffAirportId,
    };

    const saved = await saveCurrentLeg();
    if (!saved || !outbound?.pickup || !outbound?.dropoff) return;

    const hasStops = (outbound.stops?.length ?? 0) > 0;
    const reversed: RoutePickerValue = {
      pickup: outbound.dropoff,
      dropoff: outbound.pickup,
      // Stops belong to the way out; add them again if the return needs them.
      stops: [],
      miles: hasStops ? null : (outbound.miles ?? null),
      minutes: hasStops ? null : (outbound.minutes ?? null),
      distanceMiles: hasStops ? null : (outbound.distanceMiles ?? null),
      durationMinutes: hasStops ? null : (outbound.durationMinutes ?? null),
    };

    // The trip back uses the matching airport service (pickup ↔ drop-off)
    // with the same airport selected. If that service doesn't have this
    // airport, it falls back to a regular one-way ride with both addresses.
    if (outboundService) {
      const returnKind = returnKindOf(outboundKind);
      const candidate = classified[returnKind];
      const airportId =
        returnKind === "airportPickup"
          ? keep.dropoffAirportId
          : returnKind === "airportDropoff"
            ? keep.pickupAirportId
            : "";
      const fits =
        candidate &&
        Boolean(airportId) &&
        candidate.airports.some((a) => a.id === airportId);
      const svc = fits ? candidate : (classified.oneWay ?? outboundService);
      setValue("serviceTypeId", svc.id, { shouldDirty: true });
      if (svc.airportLeg === "PICKUP")
        setValue("pickupAirportId", airportId, { shouldDirty: true });
      if (svc.airportLeg === "DROPOFF")
        setValue("dropoffAirportId", airportId, { shouldDirty: true });
    }

    setValue("passengers", keep.passengers, { shouldDirty: true });
    setValue("luggage", keep.luggage, { shouldDirty: true });
    setValue("vehicleId", keep.vehicleId, { shouldDirty: true });
    setValue("route", reversed, { shouldDirty: true });

    prefillDataRef.current = {
      pickup: reversed.pickup?.address,
      dropoff: reversed.dropoff?.address,
      flightNumber: undefined,
      regularRoute: reversed,
    };
    setPrefillKey((k) => k + 1);

    toast.success(
      `Ride ${saved.count} saved. Now pick the date and time for your return.`,
    );
    setStep(1);
  }

  /**
   * Validates the current ride, adds it to the trip and clears the form.
   * Returns the trip's ride count, or null when something needs fixing.
   */
  async function saveCurrentLeg(): Promise<{ count: number } | null> {
    const fields: (keyof FormValues)[] = [
      "serviceTypeId",
      "pickupAtDate",
      "pickupAtTime",
      "passengers",
      "luggage",
      "route",
      "vehicleId",
    ];
    if (usesPickupAirport) fields.push("pickupAirportId");
    if (usesDropoffAirport) fields.push("dropoffAirportId");
    if (selectedService?.pricingStrategy === "HOURLY")
      fields.push("hoursRequested");

    const ok = await trigger(fields, { shouldFocus: false });
    if (!ok) {
      toast.error(firstErrorMessage());
      scrollToFirstError();
      return null;
    }

    const v = getValues();
    if (!selectedService || !v.route?.pickup || !v.route?.dropoff) {
      toast.error("Please complete pickup and dropoff.");
      return null;
    }

    if (selectedService.pricingStrategy === "POINT_TO_POINT") {
      const miles = routeMiles(v.route);
      if (!miles || miles <= 0) {
        toast.error("Route estimate missing. Please re-check the route.");
        return null;
      }
    }

    const pickupAtIso = localToUtcIso(
      v.pickupAtDate,
      v.pickupAtTime,
      companyTimezone,
    );

    let flightScheduledAtIso: string | null = null;
    if (v.flightScheduledAtDate && v.flightScheduledAtTime) {
      flightScheduledAtIso = localToUtcIso(
        v.flightScheduledAtDate,
        v.flightScheduledAtTime,
        companyTimezone,
      );
    } else if (v.flightScheduledAtDate) {
      flightScheduledAtIso = localToUtcIso(
        v.flightScheduledAtDate,
        "00:00",
        companyTimezone,
      );
    }

    const newLeg: SavedLeg = {
      id: `leg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      serviceTypeId: selectedService.id,
      serviceName: selectedService.name,
      vehicleId: v.vehicleId,
      vehicleName: selectedVehicle?.name ?? "Standard",
      pickupAt: pickupAtIso,
      pickupAtDate: v.pickupAtDate,
      pickupAtTime: v.pickupAtTime,
      passengers: v.passengers,
      luggage: v.luggage,
      pickupAddress: v.route.pickup.address,
      pickupPlaceId: v.route.pickup.placeId ?? null,
      pickupLat: v.route.pickup.location?.lat ?? null,
      pickupLng: v.route.pickup.location?.lng ?? null,
      dropoffAddress: v.route.dropoff.address,
      dropoffPlaceId: v.route.dropoff.placeId ?? null,
      dropoffLat: v.route.dropoff.location?.lat ?? null,
      dropoffLng: v.route.dropoff.location?.lng ?? null,
      stops: (v.route.stops ?? []).map((s) => ({
        address: s.address,
        placeId: s.placeId ?? null,
        lat: s.location?.lat ?? null,
        lng: s.location?.lng ?? null,
      })),
      distanceMiles: toNumber(v.route.miles ?? v.route.distanceMiles ?? null),
      durationMinutes: toNumber(
        v.route.minutes ?? v.route.durationMinutes ?? null,
      ),
      hoursRequested:
        selectedService.pricingStrategy === "HOURLY" ? v.hoursRequested : null,
      specialRequests: specialRequestsFor(v),
      flightAirline: v.flightAirline || null,
      flightNumber: v.flightNumber || null,
      flightScheduledAt: flightScheduledAtIso,
      flightTerminal: v.flightTerminal || null,
      flightGate: v.flightGate || null,
      eventType: v.eventType || null,
      estimateCents: estimateCents,
      callForPricing: selectedVehicle?.callForPricing ?? false,
      contactPhone: isAuthed ? v.contactPhone?.trim() || null : null,
      addons: addonPicks,
    };

    setSavedLegs((prev) => [...prev, newLeg]);

    // Reset wizard fields for the next leg (keep contact info)
    setValue("serviceTypeId", "", { shouldDirty: false });
    setValue("pickupAtDate", "", { shouldDirty: false });
    setValue("pickupAtTime", "", { shouldDirty: false });
    setValue("passengers", 0, { shouldDirty: false });
    setValue("luggage", 0, { shouldDirty: false });
    setValue("pickupAirportId", "", { shouldDirty: false });
    setValue("dropoffAirportId", "", { shouldDirty: false });
    setValue("hoursRequested", HOURLY_MIN_HOURS, { shouldDirty: false });
    setValue("route", null, { shouldDirty: false });
    setValue("vehicleId", "", { shouldDirty: false });
    setValue("specialRequests", "", { shouldDirty: false });
    setValue("flightAirline", "", { shouldDirty: false });
    setValue("flightNumber", "", { shouldDirty: false });
    setValue("flightScheduledAtDate", "", { shouldDirty: false });
    setValue("flightScheduledAtTime", "", { shouldDirty: false });
    setValue("flightTerminal", "", { shouldDirty: false });
    setValue("flightGate", "", { shouldDirty: false });
    setValue("eventType", "", { shouldDirty: false });
    setAddonPicks([]);
    clearErrors();

    return { count: savedLegs.length + 1 };
  }

  function confirmRemoveLeg() {
    if (!removeLegId) return;
    setSavedLegs((prev) => prev.filter((l) => l.id !== removeLegId));
    setRemoveLegId(null);
    toast.success("Ride removed from trip.");
  }

  async function handleSubmit() {
    if (submitting || submitted) return;
    if (
      selectedService &&
      selectedService.airportLeg !== "NONE" &&
      serviceAirports.length === 0
    ) {
      toast.error("This airport service isn't configured yet.");
      return;
    }
    const fields: (keyof FormValues)[] = [
      "serviceTypeId",
      "pickupAtDate",
      "pickupAtTime",
      "passengers",
      "luggage",
      "route",
      "vehicleId",
    ];
    if (usesPickupAirport) fields.push("pickupAirportId");
    if (usesDropoffAirport) fields.push("dropoffAirportId");
    if (selectedService?.pricingStrategy === "HOURLY")
      fields.push("hoursRequested");
    if (!isAuthed) fields.push("guestName", "guestEmail", "guestPhone");
    if (isAuthed) fields.push("contactPhone");
    const ok = await trigger(fields, { shouldFocus: false });
    if (!ok) {
      toast.error(firstErrorMessage());
      scrollToFirstError();
      return;
    }
    const v = getValues();
    if (!selectedService) {
      toast.error("Please select a service.");
      return;
    }
    if (!v.route?.pickup || !v.route?.dropoff) {
      toast.error("Please select pickup and dropoff.");
      scrollToSection("wizard-field-pickup");
      return;
    }
    if (selectedService.pricingStrategy === "POINT_TO_POINT") {
      const miles = routeMiles(v.route);
      if (!miles || miles <= 0) {
        toast.error(
          "Route estimate missing (miles). Please re-check pickup/dropoff.",
        );
        return;
      }
    }
    const pickupAtIso = localToUtcIso(
      v.pickupAtDate,
      v.pickupAtTime,
      companyTimezone,
    );
    let flightScheduledAtIso: string | null = null;
    if (v.flightScheduledAtDate && v.flightScheduledAtTime) {
      flightScheduledAtIso = localToUtcIso(
        v.flightScheduledAtDate,
        v.flightScheduledAtTime,
        companyTimezone,
      );
    } else if (v.flightScheduledAtDate) {
      flightScheduledAtIso = localToUtcIso(
        v.flightScheduledAtDate,
        "00:00",
        companyTimezone,
      );
    }
    setSubmitting(true);
    try {
      const pickup = v.route.pickup;
      const dropoff = v.route.dropoff;

      // ─── Multi-leg: submit as trip group ───
      if (savedLegs.length > 0) {
        let flightScheduledAtIsoGroup: string | null = null;
        if (v.flightScheduledAtDate && v.flightScheduledAtTime) {
          flightScheduledAtIsoGroup = localToUtcIso(
            v.flightScheduledAtDate,
            v.flightScheduledAtTime,
            companyTimezone,
          );
        } else if (v.flightScheduledAtDate) {
          flightScheduledAtIsoGroup = localToUtcIso(
            v.flightScheduledAtDate,
            "00:00",
            companyTimezone,
          );
        }

        const currentLeg = {
          serviceTypeId: selectedService!.id,
          vehicleId: v.vehicleId,
          pickupAt: pickupAtIso,
          passengers: v.passengers,
          luggage: v.luggage,
          pickupAddress: pickup.address,
          pickupPlaceId: pickup.placeId ?? null,
          pickupLat: pickup.location?.lat ?? null,
          pickupLng: pickup.location?.lng ?? null,
          dropoffAddress: dropoff.address,
          dropoffPlaceId: dropoff.placeId ?? null,
          dropoffLat: dropoff.location?.lat ?? null,
          dropoffLng: dropoff.location?.lng ?? null,
          stops: (v.route?.stops ?? []).map((s) => ({
            address: s.address,
            placeId: s.placeId ?? null,
            lat: s.location?.lat ?? null,
            lng: s.location?.lng ?? null,
          })),
          distanceMiles: toNumber(
            v.route!.miles ?? v.route!.distanceMiles ?? null,
          ),
          durationMinutes: toNumber(
            v.route!.minutes ?? v.route!.durationMinutes ?? null,
          ),
          hoursRequested:
            selectedService!.pricingStrategy === "HOURLY"
              ? v.hoursRequested
              : null,
          specialRequests: specialRequestsFor(v),
          flightAirline: v.flightAirline || null,
          flightNumber: v.flightNumber || null,
          flightScheduledAt: flightScheduledAtIsoGroup,
          flightTerminal: v.flightTerminal || null,
          flightGate: v.flightGate || null,
          eventType: v.eventType || null,
          addons: addonPicks,
        };

        const allLegs = [
          ...savedLegs.map((sl) => ({
            serviceTypeId: sl.serviceTypeId,
            vehicleId: sl.vehicleId,
            pickupAt: sl.pickupAt,
            passengers: sl.passengers,
            luggage: sl.luggage,
            pickupAddress: sl.pickupAddress,
            pickupPlaceId: sl.pickupPlaceId,
            pickupLat: sl.pickupLat,
            pickupLng: sl.pickupLng,
            dropoffAddress: sl.dropoffAddress,
            dropoffPlaceId: sl.dropoffPlaceId,
            dropoffLat: sl.dropoffLat,
            dropoffLng: sl.dropoffLng,
            stops: sl.stops,
            distanceMiles: sl.distanceMiles,
            durationMinutes: sl.durationMinutes,
            hoursRequested: sl.hoursRequested,
            specialRequests: sl.specialRequests,
            flightAirline: sl.flightAirline,
            flightNumber: sl.flightNumber,
            flightScheduledAt: sl.flightScheduledAt,
            flightTerminal: sl.flightTerminal,
            flightGate: sl.flightGate,
            eventType: sl.eventType,
            addons: sl.addons ?? [],
          })),
          currentLeg,
        ];

        const groupInput: CreateTripGroupInput = {
          discountCode: activeDiscount?.code ?? null,
          legs: allLegs,
          guestName: isAuthed ? null : v.guestName.trim(),
          guestEmail: isAuthed ? null : v.guestEmail.trim().toLowerCase(),
          guestPhone: isAuthed ? null : v.guestPhone.trim(),
          contactPhone: isAuthed ? v.contactPhone?.trim() : null,
        };

        const groupRes = await createTripGroupBooking(groupInput);
        const groupData = groupRes as any;
        if (groupData?.error) {
          toast.error(groupData.error);
          setSubmitting(false);
          return;
        }
        setSubmitted(true);
        toast.success(`Multi-day trip submitted! (${allLegs.length} rides)`);
        const groupBookingId = groupData?.firstBookingId ?? null;
        const groupClaimToken = groupData?.claimToken ?? null;
        const groupHref = groupBookingId
          ? groupClaimToken
            ? `/book/success?id=${encodeURIComponent(String(groupBookingId))}&t=${encodeURIComponent(String(groupClaimToken))}`
            : `/book/success?id=${encodeURIComponent(String(groupBookingId))}`
          : "/book/success";
        router.push(groupHref);
        return;
      }

      // ─── Single ride: existing flow ───
      const res = await createBookingRequest({
        discountCode: activeDiscount?.code ?? null,
        addons: addonPicks,
        serviceTypeId: selectedService.id,
        vehicleId: v.vehicleId,
        pickupAt: pickupAtIso,
        passengers: v.passengers,
        luggage: v.luggage,
        pickupAddress: pickup.address,
        pickupPlaceId: pickup.placeId ?? null,
        pickupLat: pickup.location?.lat ?? null,
        pickupLng: pickup.location?.lng ?? null,
        dropoffAddress: dropoff.address,
        dropoffPlaceId: dropoff.placeId ?? null,
        dropoffLat: dropoff.location?.lat ?? null,
        dropoffLng: dropoff.location?.lng ?? null,
        contactPhone: isAuthed ? v.contactPhone?.trim() : null,
        stops: (v.route?.stops ?? []).map((s) => ({
          address: s.address,
          placeId: s.placeId ?? null,
          lat: s.location?.lat ?? null,
          lng: s.location?.lng ?? null,
        })),
        distanceMiles: toNumber(v.route.miles ?? v.route.distanceMiles ?? null),
        durationMinutes: toNumber(
          v.route.minutes ?? v.route.durationMinutes ?? null,
        ),
        hoursRequested:
          selectedService.pricingStrategy === "HOURLY"
            ? v.hoursRequested
            : null,
        specialRequests: specialRequestsFor(v),
        flightAirline: v.flightAirline || null,
        flightNumber: v.flightNumber || null,
        flightScheduledAt: flightScheduledAtIso,
        flightTerminal: v.flightTerminal || null,
        flightGate: v.flightGate || null,
        guestName: isAuthed ? null : v.guestName.trim(),
        guestEmail: isAuthed ? null : v.guestEmail.trim().toLowerCase(),
        guestPhone: isAuthed ? null : v.guestPhone.trim(),
        eventType: v.eventType || null,
      });
      const data = res as any;
      if (data?.error) {
        toast.error(data.error);
        setSubmitting(false);
        return;
      }
      setSubmitted(true);
      toast.success("Request submitted.");
      const bookingId = data?.bookingId ?? null;
      const claimToken = data?.claimToken ?? null;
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

  const inputsKey = `${step}-${serviceTypeId || "none"}-${usesPickupAirport ? "P" : ""}${usesDropoffAirport ? "D" : ""}-${prefillKey}`;
  const hasFlightInfo =
    flightAirline ||
    flightNumber ||
    flightScheduledAtDate ||
    flightTerminal ||
    flightGate;

  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth <= 1068);
    checkMobile();
    window.addEventListener("resize", checkMobile);
    return () => window.removeEventListener("resize", checkMobile);
  }, []);

  // ─── Checklist props (computed from form state) ───
  const hasPickup = usesPickupAirport
    ? Boolean(pickupAirportId)
    : Boolean(route?.pickup?.address);
  const hasDropoff = usesDropoffAirport
    ? Boolean(dropoffAirportId)
    : Boolean(route?.dropoff?.address);

  const hasContactInfo = isAuthed
    ? Boolean(watch("contactPhone")?.trim())
    : Boolean(guestName.trim() && guestEmail.trim() && guestPhone.trim());

  const contactPhone = watch("contactPhone");

  const contactLabel = useMemo(() => {
    if (isAuthed) {
      const phone = contactPhone?.trim();
      if (!phone) return null;
      return formatPhone(phone);
    }
    return guestName.trim() || null;
  }, [isAuthed, contactPhone, guestName]);

  const checklistDateTimeLabel = useMemo(() => {
    if (!pickupAtDate || !pickupAtTime) return null;
    try {
      const [y, m, d] = pickupAtDate.split("-");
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

  const checklistEstimateLabel = useMemo(() => {
    if (!selectedVehicle) return null;
    if (selectedVehicle.callForPricing)
      return selectedVehicle.callForPricingMessage || "Call for pricing";
    if (estimateCents <= 0) return null;
    return `$${centsToUsd(estimateCents)}`;
  }, [selectedVehicle, estimateCents]);

  const checklistNode = (
    <BookingWizardChecklist
      currentStep={step}
      onGoToStep={(s) => setStep(s as 1 | 2 | 3)}
      hasService={Boolean(selectedService)}
      serviceName={selectedService?.name ?? null}
      hasDateTime={Boolean(pickupAtDate && pickupAtTime)}
      dateTimeLabel={checklistDateTimeLabel}
      hasPassengersLuggage={passengers >= 1}
      passengersLuggageLabel={
        passengers >= 1
          ? `${passengers} passenger${passengers !== 1 ? "s" : ""}${luggage > 0 ? `, ${luggage} bag${luggage !== 1 ? "s" : ""}` : ""}`
          : null
      }
      hasPickup={hasPickup}
      pickupLabel={shortAddress(
        usesPickupAirport
          ? (serviceAirports.find((a) => a.id === pickupAirportId)?.name ??
              null)
          : (route?.pickup?.address ?? null),
      )}
      hasDropoff={hasDropoff}
      dropoffLabel={shortAddress(
        usesDropoffAirport
          ? (serviceAirports.find((a) => a.id === dropoffAirportId)?.name ??
              null)
          : (route?.dropoff?.address ?? null),
      )}
      hasVehicle={Boolean(selectedVehicle)}
      vehicleName={selectedVehicle?.name ?? null}
      estimateLabel={checklistEstimateLabel}
      hasContactInfo={hasContactInfo}
      contactLabel={contactLabel}
    />
  );

  // Step 1 field groups, in this order for every service: pickup / dropoff /
  // map, date & time, then passengers & luggage.
  const routeFields = (
    <>
      <div className={styles.pickupDropoffContainer}>
        <div id='wizard-field-pickup' className={styles.sectionBox}>
          <label
            className={`cardTitle h5${usesPickupAirport ? (errors.pickupAirportId ? " redBorder" : "") : pickupLabelRed ? " redBorder" : ""}`}
          >
            {usesPickupAirport ? "Pickup airport" : "Pickup"}
          </label>
          {usesPickupAirport ? (
            <div
              className={styles.airportOptions}
              role='radiogroup'
              aria-label='Pickup airport'
            >
              {serviceAirports.map((a) => (
                <label
                  key={a.id}
                  className={`${styles.airportOption}${pickupAirportId === a.id ? ` ${styles.airportOptionActive}` : ""}`}
                >
                  <input
                    type='radio'
                    name='pickupAirport'
                    value={a.id}
                    checked={pickupAirportId === a.id}
                    onChange={() => {
                      setValue("pickupAirportId", a.id, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                      clearErrors("pickupAirportId");
                      applyAirportToRoute("pickup", a.id);
                    }}
                  />
                  <span className={styles.airportOptionText}>
                    <span className={styles.airportOptionName}>
                      {a.name} ({a.iata})
                    </span>
                    {a.address ? (
                      <span className={styles.airportOptionAddress}>
                        {a.address}
                      </span>
                    ) : null}
                  </span>
                </label>
              ))}
              <div className='miniNote'>
                Don&apos;t see your airport? Call{" "}
                <a href='tel:+14803006003' className='inlineLink'>
                  (480) 300-6003
                </a>
                .
              </div>
            </div>
          ) : (
            <input
              key={`pickup-input-${step}-${prefillKey}`}
              ref={pickupInputRef}
              placeholder='Enter pickup address'
              autoComplete='off'
              className='input emptySmall'
              defaultValue={route?.pickup?.address ?? ""}
            />
          )}
        </div>

        {/* STOPS SECTION */}
        {(route?.stops?.length ?? 0) > 0 &&
          selectedService?.pricingStrategy !== "HOURLY" && (
            <div className={styles.stopsListWizard}>
              {route?.stops?.map((stop, index) => (
                <div key={stop.id} className={styles.stopRowWizard}>
                  <div className={styles.stopBadgeWizard}>{index + 1}</div>
                  <input
                    type='text'
                    placeholder={`Stop ${index + 1} address...`}
                    defaultValue={stop.address}
                    className='input emptySmall'
                    style={{ flex: 1 }}
                    ref={(el) => {
                      if (el && window.google?.maps?.places) {
                        const existingAC = (el as any).__stopAC;
                        if (!existingAC) {
                          const ac = new window.google.maps.places.Autocomplete(
                            el,
                            {
                              fields: [
                                "place_id",
                                "formatted_address",
                                "geometry",
                              ],
                              componentRestrictions: {
                                country: "us",
                              },
                            },
                          );
                          ac.addListener("place_changed", () => {
                            const place = ac.getPlace();
                            const loc = place?.geometry?.location;
                            if (
                              !place?.place_id ||
                              !place?.formatted_address ||
                              !loc
                            )
                              return;

                            const currentRoute = getValues("route");
                            const currentStops = [
                              ...(currentRoute?.stops ?? []),
                            ];
                            const stopIdx = currentStops.findIndex(
                              (s) => s.id === stop.id,
                            );

                            if (stopIdx >= 0) {
                              currentStops[stopIdx] = {
                                ...currentStops[stopIdx],
                                address: String(place.formatted_address),
                                placeId: String(place.place_id),
                                location: {
                                  lat: loc.lat(),
                                  lng: loc.lng(),
                                },
                              };

                              setValue(
                                "route",
                                {
                                  pickup: currentRoute?.pickup ?? null,
                                  dropoff: currentRoute?.dropoff ?? null,
                                  stops: currentStops,
                                  miles: null,
                                  minutes: null,
                                  distanceMiles: null,
                                  durationMinutes: null,
                                },
                                {
                                  shouldDirty: true,
                                  shouldValidate: true,
                                },
                              );
                            }
                          });
                          (el as any).__stopAC = ac;
                        }
                      }
                    }}
                  />
                  <button
                    type='button'
                    onClick={() => {
                      const currentRoute = getValues("route");
                      const newStops = (currentRoute?.stops ?? []).filter(
                        (s) => s.id !== stop.id,
                      );
                      setValue(
                        "route",
                        {
                          pickup: currentRoute?.pickup ?? null,
                          dropoff: currentRoute?.dropoff ?? null,
                          stops: newStops,
                          miles: null,
                          minutes: null,
                          distanceMiles: null,
                          durationMinutes: null,
                        },
                        { shouldDirty: true, shouldValidate: true },
                      );
                    }}
                    className={styles.removeStopBtnWizard}
                    title='Remove stop'
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          )}

        {/* ADD STOP BUTTON — hidden for hourly/charter services, and for
            services that don't take extra stops (set in the admin) */}
        {selectedService?.pricingStrategy !== "HOURLY" &&
          stopFeeCents != null && (
            <button
              type='button'
              onClick={() => {
                const currentRoute = getValues("route");
                const newStop = {
                  id: `stop-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
                  address: "",
                  placeId: "",
                  location: { lat: 0, lng: 0 },
                };
                setValue(
                  "route",
                  {
                    pickup: currentRoute?.pickup ?? null,
                    dropoff: currentRoute?.dropoff ?? null,
                    stops: [...(currentRoute?.stops ?? []), newStop],
                    miles: currentRoute?.miles ?? null,
                    minutes: currentRoute?.minutes ?? null,
                    distanceMiles: currentRoute?.distanceMiles ?? null,
                    durationMinutes: currentRoute?.durationMinutes ?? null,
                  },
                  { shouldDirty: true, shouldValidate: true },
                );
              }}
              className={styles.addStopBtnWizard}
            >
              <span>➕</span> Add a stop
              <span className={styles.addStopFeeWizard}>
                ({stopPriceLabel})
              </span>
            </button>
          )}

        <div id='wizard-field-dropoff' className={styles.sectionBox}>
          <label
            className={`cardTitle h5${usesDropoffAirport ? (errors.dropoffAirportId ? " redBorder" : "") : dropoffLabelRed ? " redBorder" : ""}`}
          >
            {usesDropoffAirport ? "Dropoff airport" : "Dropoff"}
          </label>
          {usesDropoffAirport ? (
            <div
              className={styles.airportOptions}
              role='radiogroup'
              aria-label='Dropoff airport'
            >
              {serviceAirports.map((a) => (
                <label
                  key={a.id}
                  className={`${styles.airportOption}${dropoffAirportId === a.id ? ` ${styles.airportOptionActive}` : ""}`}
                >
                  <input
                    type='radio'
                    name='dropoffAirport'
                    value={a.id}
                    checked={dropoffAirportId === a.id}
                    onChange={() => {
                      setValue("dropoffAirportId", a.id, {
                        shouldDirty: true,
                        shouldValidate: true,
                      });
                      clearErrors("dropoffAirportId");
                      applyAirportToRoute("dropoff", a.id);
                    }}
                  />
                  <span className={styles.airportOptionText}>
                    <span className={styles.airportOptionName}>
                      {a.name} ({a.iata})
                    </span>
                    {a.address ? (
                      <span className={styles.airportOptionAddress}>
                        {a.address}
                      </span>
                    ) : null}
                  </span>
                </label>
              ))}
              <div className='miniNote'>
                Don&apos;t see your airport? Call{" "}
                <a href='tel:+14803006003' className='inlineLink'>
                  (480) 300-6003
                </a>
                .
              </div>
            </div>
          ) : (
            <input
              key={`dropoff-input-${step}-${prefillKey}`}
              ref={dropoffInputRef}
              placeholder='Enter dropoff address'
              autoComplete='off'
              className='input emptySmall'
              defaultValue={route?.dropoff?.address ?? ""}
            />
          )}
        </div>
      </div>

      {(route?.stops?.length ?? 0) > 0 &&
        selectedService?.pricingStrategy !== "HOURLY" && (
          <div className={styles.stopSurchargeInfo}>
            <span>
              🛑 {route?.stops?.length} extra stop
              {(route?.stops?.length ?? 0) > 1 ? "s" : ""}
            </span>
            <span className={styles.stopSurchargeAmount}>
              +{formatUsd(stopsCents)} surcharge
            </span>
          </div>
        )}

      {/* ✅ ROUTE PICKER — now inline under dropoff */}
      <div className={styles.routePickerInline}>
        <Controller
          name='route'
          control={control}
          rules={{
            validate: (v) => {
              if (!v?.pickup || !v?.dropoff)
                return "Please select pickup and dropoff.";
              if (selectedService?.pricingStrategy === "POINT_TO_POINT") {
                const miles = toNumber(v.miles ?? v.distanceMiles ?? null);
                if (!miles || miles <= 0)
                  return "Route estimate missing (miles). Please re-check the route.";
              }
              return true;
            },
          }}
          render={({ field }) => (
            <RoutePicker
              value={field.value}
              onChange={(next) => {
                const prev = getValues("route");
                if (routeEquals(prev, next)) return;
                field.onChange(next);
                clearErrors("route");
              }}
              pickupInputRef={pickupInputRef}
              dropoffInputRef={dropoffInputRef}
              inputsKey={inputsKey}
            />
          )}
        />
      </div>
    </>
  );

  const dateFields = (
    <>
      <div id='wizard-field-datetime' className={styles.sectionBox}>
        {" "}
        <label className={labelCx(false)}>Pickup date & time</label>
        <BookingDateTimeWithBlackouts
          key={`dt-${prefillKey}`}
          date={pickupAtDate}
          time={pickupAtTime}
          dateError={Boolean(errors.pickupAtDate)}
          timeError={Boolean(errors.pickupAtTime)}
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
        <div className='miniNote' style={{ marginTop: 8 }}>
          🕐 All times are in {companyTimezoneLabel}
        </div>
        {pickupTooSoon && (
          <div
            className='miniNote'
            style={{
              color: "rgba(180,0,0,0.85)",
              marginTop: 8,
              fontWeight: 700,
              fontSize: 16,
              letterSpacing: "normal",
              lineHeight: 1.2,
            }}
          >
            {LEAD_TIME_MESSAGE} Please choose a later date or time.
          </div>
        )}
      </div>
    </>
  );

  // Hourly charters (weddings, nights out, golf) don't ask about luggage.
  const showLuggage = selectedService?.pricingStrategy !== "HOURLY";
  const passengersSelect = (
    <div style={{ display: "grid", gap: 20 }}>
      <label className={labelCx(Boolean(errors.passengers))}>Passengers</label>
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
        {Array.from({ length: 56 }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </div>
  );

  const partyFields = (
    <div id='wizard-field-passengers-luggage' className={styles.sectionBox}>
      {showLuggage ? (
        <Grid2>
          {passengersSelect}
          <div style={{ display: "grid", gap: 20 }}>
            <label className={labelCx(Boolean(errors.luggage))}>Luggage</label>
            <select
              value={luggage}
              onChange={(e) => {
                setValue("luggage", Number(e.target.value), {
                  shouldDirty: true,
                  shouldValidate: true,
                });
                clearErrors("luggage");
              }}
              className='selectBorder emptySmall'
            >
              <option value={0}>None</option>
              {Array.from({ length: 56 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </Grid2>
      ) : (
        passengersSelect
      )}
    </div>
  );

  return (
    <section className={styles.container}>
      <LayoutWrapper>
        <div className={styles.content}>
          {/* ✅ LEFT COLUMN: Sticky checklist (desktop only) */}
          {!isMobile && (
            <div className={styles.checklistContainer}>
              {checklistNode}
              {isMultiLeg && (
                <div
                  style={{
                    background: "rgba(0,0,0,0.04)",
                    border: "1px solid rgba(0,0,0,0.1)",
                    borderRadius: 8,
                    padding: "10px 14px",
                    marginTop: 12,
                    backgroundColor: "#eaf8ee",
                    borderColor: "#bfe8cc",
                    outline: "2px solid #4e94ec33",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "flex-start",
                    justifyContent: "flex-start",
                    gap: "1rem",
                  }}
                >
                  <strong>
                    🗓️ {savedLegs.length} ride
                    {savedLegs.length > 1 ? "s" : ""} added
                  </strong>
                  <span style={{ opacity: 0.7, marginLeft: 8 }}>
                    {savedLegs.some((l) => l.callForPricing)
                      ? `(from $${centsToUsd(savedLegsTotal)}+ so far)`
                      : `($${centsToUsd(savedLegsTotal)} so far)`}
                  </span>{" "}
                  {savedLegs.map((leg, idx) => (
                    <div
                      key={leg.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "flex-start",
                        padding: "10px 0",
                        borderBottom: "1px solid rgba(0,0,0,0.08)",
                        gap: 12,
                      }}
                    >
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: "1.4rem" }}>
                          Ride {idx + 1}: {leg.serviceName}
                        </div>
                        <div
                          style={{
                            fontSize: "1.3rem",
                            opacity: 0.7,
                            marginTop: 2,
                          }}
                        >
                          {leg.pickupAtDate} @ {leg.pickupAtTime} ·{" "}
                          {leg.vehicleName}
                        </div>
                        <div
                          style={{
                            fontSize: "1.2rem",
                            opacity: 0.6,
                            marginTop: 2,
                          }}
                        >
                          {shortAddress(leg.pickupAddress, 45)} →{" "}
                          {shortAddress(leg.dropoffAddress, 45)}
                        </div>
                      </div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          flexShrink: 0,
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: "1.4rem" }}>
                          {leg.callForPricing
                            ? "TBD"
                            : `$${centsToUsd(leg.estimateCents)}`}
                        </span>
                        <button
                          type='button'
                          onClick={() => setRemoveLegId(leg.id)}
                          title='Remove this ride'
                          style={{
                            background: "none",
                            border: "none",
                            cursor: "pointer",
                            fontSize: 16,
                            opacity: 0.5,
                            padding: "2px 6px",
                          }}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className={styles.right}>
            <div ref={wizardTopRef} className={styles.wizardTop} />

            {/* Phones and tablets: the multi-ride banner above the wizard */}
            {isMobile && isMultiLeg && (
              <div className={styles.checklistMobile}>
                {isMultiLeg && (
                  <div
                    style={{
                      background: "rgba(0,0,0,0.04)",
                      border: "1px solid rgba(0,0,0,0.1)",
                      borderRadius: 5,
                      padding: "10px 14px",
                      marginTop: 12,
                      fontSize: "2rem",
                      backgroundColor: "#eaf8ee",
                      borderColor: "#bfe8cc",
                      outline: "2px solid #4e94ec33",
                    }}
                  >
                    <strong>
                      🗓️ {savedLegs.length} ride
                      {savedLegs.length > 1 ? "s" : ""} added
                    </strong>
                    <span style={{ opacity: 0.7, marginLeft: 8 }}>
                      {savedLegs.some((l) => l.callForPricing)
                        ? `(from $${centsToUsd(savedLegsTotal)}+ so far)`
                        : `($${centsToUsd(savedLegsTotal)} so far)`}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className={styles.wizard}>
              {/* The steps as tabs along the top, on every screen size. */}
              <WizardTabs
                title='Book a ride'
                step={step}
                onGoToStep={(n) => setStep(n)}
              />

              {/* STEP 1 */}
              {step === 1 ? (
                <div className={`${styles.contentBox} ${styles.stepPane}`}>
                  <h2 className='underline'>1. Trip details</h2>
                  <p className='subheading'>
                    {isMultiLeg
                      ? `Adding ride ${savedLegs.length + 1} to your trip`
                      : "Please provide the details for your trip below"}
                  </p>

                  {hasNoServices ? (
                    <div
                      className='miniNote'
                      style={{ color: "rgba(180,0,0,0.8)" }}
                    >
                      No services are available yet. An admin needs to create at
                      least one service before bookings can be requested.
                    </div>
                  ) : null}

                  <div
                    id='wizard-field-service'
                    style={{
                      marginBottom: 20,
                    }}
                    className={styles.sectionBox}
                  >
                    <label className={labelCx(Boolean(errors.serviceTypeId))}>
                      Service
                    </label>
                    <select
                      value={serviceTypeId}
                      onChange={(e) => {
                        const next = e.target.value;
                        setValue("pickupAirportId", "", {
                          shouldDirty: true,
                        });
                        setValue("dropoffAirportId", "", {
                          shouldDirty: true,
                        });
                        setValue("route", null, { shouldDirty: true });
                        setValue("vehicleId", "", { shouldDirty: true });
                        setValue("flightAirline", "", {
                          shouldDirty: true,
                        });
                        setValue("flightNumber", "", { shouldDirty: true });
                        setValue("flightScheduledAtDate", "", {
                          shouldDirty: true,
                        });
                        setValue("flightScheduledAtTime", "", {
                          shouldDirty: true,
                        });
                        setValue("flightTerminal", "", {
                          shouldDirty: true,
                        });
                        setValue("flightGate", "", { shouldDirty: true });
                        setValue("serviceTypeId", next, {
                          shouldDirty: true,
                          shouldValidate: true,
                        });
                        clearErrors([
                          "serviceTypeId",
                          "pickupAirportId",
                          "dropoffAirportId",
                          "route",
                          "vehicleId",
                        ]);
                        const svc = services.find((s) => s.id === next);
                        if (svc?.pricingStrategy === "HOURLY") {
                          setValue("luggage", 0, { shouldDirty: true });
                          setValue(
                            "hoursRequested",
                            Math.max(
                              getValues("hoursRequested") || HOURLY_MIN_HOURS,
                              HOURLY_MIN_HOURS,
                            ),
                            { shouldDirty: true, shouldValidate: true },
                          );
                        }
                      }}
                      // className='input emptySmall'
                      className='selectBorder emptySmall'
                      disabled={hasNoServices}
                    >
                      <option value=''>Select a service...</option>
                      {services.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {routeFields}
                  {dateFields}
                  {partyFields}

                  {selectedService?.pricingStrategy === "HOURLY" ? (
                    <div style={{ display: "grid", gap: 8 }}>
                      <label
                        className={labelCx(Boolean(errors.hoursRequested))}
                      >
                        Hours needed ({HOURLY_MIN_LABEL})
                      </label>
                      <input
                        type='number'
                        min={HOURLY_MIN_HOURS}
                        step={1}
                        value={hoursRequested}
                        onChange={(e) => {
                          setValue("hoursRequested", Number(e.target.value), {
                            shouldDirty: true,
                            shouldValidate: true,
                          });
                          clearErrors("hoursRequested");
                        }}
                        className='input emptySmall'
                      />
                      <div style={{ fontSize: 12, opacity: 0.7 }}>
                        Vehicle minimum applies after you choose a vehicle
                        category.
                      </div>
                    </div>
                  ) : null}

                  {selectedService?.pricingStrategy === "HOURLY" ? (
                    <div style={{ display: "grid", gap: 8 }}>
                      <label className='cardTitle h5'>
                        Occasion (optional)
                      </label>
                      <select
                        value={
                          watch("eventType")?.startsWith("Other:")
                            ? "Other"
                            : watch("eventType")
                        }
                        onChange={(e) =>
                          setValue("eventType", e.target.value, {
                            shouldDirty: true,
                          })
                        }
                        className='selectBorder emptySmall'
                      >
                        <option value=''>Select...</option>
                        <option value='Wedding'>Wedding</option>
                        <option value='Corporate'>Corporate</option>
                        <option value='Night Out'>Night Out</option>
                        <option value='Other'>Other</option>
                      </select>
                      {(watch("eventType") === "Other" ||
                        watch("eventType")?.startsWith("Other:")) && (
                        <input
                          defaultValue=''
                          onChange={(e) =>
                            setValue(
                              "eventType",
                              e.target.value
                                ? `Other: ${e.target.value}`
                                : "Other",
                              { shouldDirty: true },
                            )
                          }
                          className='input emptySmall'
                          placeholder='Describe the event...'
                        />
                      )}
                    </div>
                  ) : null}

                  {/* Flight Information Section */}
                  {isAirportService && (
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
                          <span style={{ marginRight: 8 }}>✈️</span>
                          Flight Information{" "}
                          <span style={{ fontWeight: 400, opacity: 0.7 }}>
                            (optional)
                          </span>
                        </div>
                        <p
                          className='miniNote'
                          style={{ marginBottom: 16, marginTop: 8 }}
                        >
                          {usesPickupAirport
                            ? "Provide your flight details so we can monitor for delays and adjust your pickup time if needed."
                            : "Provide your flight details so your driver knows which terminal to drop you off at."}
                        </p>
                        <FlightTracker
                          key={`ft-${prefillKey}`}
                          hideCta
                          airportLeg={usesPickupAirport ? "PICKUP" : "DROPOFF"}
                          initialDate={pickupAtDate}
                          initialFlightNumber={
                            prefillKey > 0
                              ? prefillDataRef.current.flightNumber
                              : undefined
                          }
                          onFlightFound={(data) => {
                            if (data.airline)
                              setValue("flightAirline", data.airline, {
                                shouldDirty: true,
                              });
                            if (data.flightNumber)
                              setValue(
                                "flightNumber",
                                data.flightNumber
                                  .replace(/\s+/g, "")
                                  .toUpperCase(),
                                { shouldDirty: true },
                              );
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
                            if (data.departureAirport)
                              setFlightDepIata(data.departureAirport);
                            if (data.arrivalAirport)
                              setFlightArrIata(data.arrivalAirport);
                          }}
                        />
                      </div>
                    </div>
                  )}

                  <div
                    className={styles.bottomBtnContainer}
                    style={{ marginLeft: "auto" }}
                  >
                    <Button
                      type='button'
                      text='Next: Choose Vehicle →'
                      btnType='greenReg'
                      onClick={goStep2}
                    />
                  </div>
                </div>
              ) : null}

              {/* STEP 2 */}
              {step === 2 ? (
                <div id='wizard-field-vehicle' className={styles.stepPane}>
                  <h2 className='underline'>2. Choose a vehicle</h2>
                  <p className='subheading'>Choose a vehicle category</p>
                  <br />
                  <div className={styles.sectionBox}>
                    <label className={labelCx(Boolean(errors.vehicleId))}>
                      Vehicle category
                    </label>
                    <div style={{ display: "grid", gap: 10 }}>
                      {filteredVehicles.map((v) => {
                        const isSelected = v.id === vehicleId;
                        const rowQuote = selectedService
                          ? calcQuoteCents({
                              pricingStrategy: toStrategy(
                                selectedService.pricingStrategy,
                              ),
                              distanceMiles:
                                selectedService.pricingStrategy ===
                                "POINT_TO_POINT"
                                  ? distanceMiles
                                  : null,
                              durationMinutes:
                                selectedService.pricingStrategy ===
                                "POINT_TO_POINT"
                                  ? durationMinutes
                                  : null,
                              hoursRequested:
                                selectedService.pricingStrategy === "HOURLY"
                                  ? hoursRequested
                                  : null,
                              stopCount: route?.stops?.length ?? 0,
                              stopFeeCents: stopFeeCents ?? 0,
                              addonsCents,
                              fees: (selectedService.fees ?? []).map((f) => ({
                                label: f.label,
                                amountCents: f.amountCents,
                              })),
                              vehicleMinHours: v.minHours ?? 0,
                              serviceMinHours: selectedService.minHours ?? 0,
                              serviceMinFareCents: selectedService.minFareCents,
                              serviceBaseFeeCents: selectedService.baseFeeCents,
                              servicePerMileCents: selectedService.perMileCents,
                              servicePerMinuteCents:
                                selectedService.perMinuteCents,
                              servicePerHourCents: selectedService.perHourCents,
                              vehicleBaseFareCents: v.baseFareCents ?? 0,
                              vehiclePerMileCents: v.perMileCents ?? 0,
                              vehiclePerMinuteCents: v.perMinuteCents ?? 0,
                              vehiclePerHourCents: v.perHourCents ?? 0,
                            })
                          : null;
                        const rowEstimateCents = rowQuote?.totalCents ?? 0;
                        const rowMinHours =
                          selectedService?.pricingStrategy === "HOURLY"
                            ? v.minHours
                            : null;
                        const rowBillable =
                          selectedService?.pricingStrategy === "HOURLY"
                            ? billableHoursFor(hoursRequested, v.minHours)
                            : null;
                        return (
                          <button
                            key={v.id}
                            type='button'
                            onClick={() => {
                              setValue("vehicleId", v.id, {
                                shouldDirty: true,
                                shouldValidate: true,
                              });
                              clearErrors("vehicleId");
                              if (
                                selectedService?.pricingStrategy === "HOURLY"
                              ) {
                                setValue(
                                  "hoursRequested",
                                  Math.max(
                                    hoursRequested || HOURLY_MIN_HOURS,
                                    v.minHours || 0,
                                  ),
                                  { shouldDirty: true, shouldValidate: true },
                                );
                              }
                            }}
                            style={{
                              textAlign: "left",
                              padding: 14,
                              borderRadius: 7,
                              border: isSelected
                                ? "2px solid rgba(0,0,0,0.6)"
                                : "1px solid rgba(0,0,0,0.25)",
                              background: "white",
                              cursor: "pointer",
                              display: "grid",
                              gap: 6,
                            }}
                          >
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                gap: 12,
                              }}
                            >
                              <div className='emptyTitle'>{v.name}</div>
                              <div
                                className='emptyTitleSmall'
                                style={{ textAlign: "right", width: "100%" }}
                              >
                                {v.callForPricing
                                  ? v.callForPricingMessage ||
                                    "Call for pricing"
                                  : `$${centsToUsd(rowEstimateCents)}`}
                              </div>
                            </div>
                            <div className='val'>
                              Capacity: {v.capacity} • Luggage:{" "}
                              {v.luggageCapacity}
                              {rowMinHours !== null
                                ? ` • Min hours: ${rowMinHours}`
                                : ""}
                              {rowBillable !== null
                                ? ` • Billable hours: ${rowBillable}`
                                : ""}
                            </div>
                            {v.description ? (
                              <div style={{ fontSize: 12, opacity: 0.75 }}>
                                {v.description}
                              </div>
                            ) : null}
                          </button>
                        );
                      })}
                      {filteredVehicles.length === 0 && passengers > 0 && (
                        <div className='miniNote' style={{ marginTop: 8 }}>
                          No vehicles available for {passengers} passengers.
                          Please adjust your party size or{" "}
                          <a href='tel:+14803006003' className='inlineLink'>
                            contact us
                          </a>{" "}
                          for a custom quote.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 10,
                      marginTop: 20,
                    }}
                  >
                    <button
                      type='button'
                      onClick={() => setStep(1)}
                      className='secondaryBtn'
                    >
                      Back
                    </button>
                    <button
                      type='button'
                      onClick={goStep3}
                      className='primaryBtn'
                    >
                      Next
                    </button>
                  </div> */}
                  <div
                    className={styles.bottomBtnContainer}
                    style={{ marginTop: "5rem" }}
                  >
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
                      onClick={goStep3}
                    />
                  </div>
                </div>
              ) : null}

              {/* STEP 3 */}
              {step === 3 ? (
                <div
                  className={styles.stepPane}
                  style={{ display: "grid", gap: 30 }}
                >
                  <h2 className='underline'>3. Confirm</h2>
                  <p className='subheading'>Overview</p>
                  <div className='box'>
                    <SummaryRow
                      label='Service'
                      value={selectedService?.name ?? "—"}
                    />
                    <SummaryRow
                      label='Pickup time'
                      value={
                        pickupAtDate && pickupAtTime
                          ? `${pickupAtDate} @ ${pickupAtTime} (${companyTimezoneLabel})`
                          : "—"
                      }
                    />
                    <SummaryRow label='Passengers' value={String(passengers)} />
                    {showLuggage && (
                      <SummaryRow
                        label='Luggage'
                        value={luggage > 0 ? String(luggage) : "None"}
                      />
                    )}
                    <SummaryRow
                      label='Phone'
                      value={
                        isAuthed
                          ? formatPhone(watch("contactPhone")) || "—"
                          : formatPhone(guestPhone) || "—"
                      }
                    />
                    <SummaryRow
                      label='Pickup'
                      value={route?.pickup?.address ?? "—"}
                    />
                    <SummaryRow
                      label='Dropoff'
                      value={route?.dropoff?.address ?? "—"}
                      noBorder
                    />
                    {(route?.stops?.length ?? 0) > 0 && (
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
                            🛑 Extra Stops ({route?.stops?.length})
                          </div>
                        </div>
                        {route?.stops?.map((stop, index) => (
                          <SummaryRow
                            key={stop.id}
                            label={`Stop ${index + 1}`}
                            value={stop.address || "—"}
                          />
                        ))}
                        <SummaryRow
                          label='Stop surcharge'
                          value={formatUsd(stopsCents)}
                        />
                        <SummaryRow
                          label='Est. wait time'
                          value={`+${(route?.stops?.length ?? 0) * STOP_WAIT_TIME_MINUTES} min`}
                        />
                      </>
                    )}
                    {addonLines.length > 0 && (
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
                            ✨ Add-ons
                          </div>
                        </div>
                        {addonLines.map((l) => (
                          <SummaryRow
                            key={l.serviceAddonId}
                            label={addonLineLabel(l)}
                            value={formatUsd(l.totalPriceCents)}
                          />
                        ))}
                      </>
                    )}
                    {(selectedService?.fees?.length ?? 0) > 0 && (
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
                            💰 Service Fees
                          </div>
                        </div>
                        {selectedService?.fees?.map((fee) => (
                          <SummaryRow
                            key={fee.id}
                            label={fee.label}
                            value={`$${(fee.amountCents / 100).toFixed(2)}`}
                          />
                        ))}
                      </>
                    )}
                    {selectedService?.pricingStrategy === "HOURLY" ? (
                      <>
                        <SummaryRow
                          label='Hours requested'
                          value={String(hoursRequested)}
                        />
                        <SummaryRow
                          label='Billable hours (min applied)'
                          value={String(billableHours ?? hoursRequested)}
                        />
                        {watch("eventType") && (
                          <SummaryRow
                            label='Event type'
                            value={watch("eventType")}
                          />
                        )}
                      </>
                    ) : null}
                    <br />
                    {hasFlightInfo && (
                      <div className={styles.flightSummaryCard}>
                        <div className={styles.flightSummaryTop}>
                          {flightAirline && (
                            <span className={styles.flightSummaryAirlineCode}>
                              {flightAirline.slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          {flightAirline && (
                            <span className={styles.flightSummaryAirlineName}>
                              {flightAirline}
                            </span>
                          )}
                          {flightNumber && (
                            <span className={styles.flightSummaryFlightNum}>
                              {flightNumber}
                            </span>
                          )}
                        </div>

                        {flightDepIata && flightArrIata && (
                          <div className={styles.flightSummaryRoute}>
                            <div className={styles.flightSummaryIata}>
                              {flightDepIata}
                            </div>
                            <div className={styles.flightSummaryPath}>
                              <div className={styles.flightSummaryDashedLine} />
                              <span className={styles.flightSummaryPlane}>
                                ✈
                              </span>
                              <div className={styles.flightSummaryDot} />
                            </div>
                            <div className={styles.flightSummaryIata}>
                              {flightArrIata}
                            </div>
                          </div>
                        )}

                        <div className={styles.flightSummaryTimes}>
                          <div className={styles.flightSummaryTimeBlock}>
                            <div className={styles.flightSummaryTimeLabel}>
                              {usesPickupAirport ? "Arriving" : "Departing"}
                            </div>
                            <div className={styles.flightSummaryTimeValue}>
                              {flightScheduledAtDate && flightScheduledAtTime
                                ? (() => {
                                    try {
                                      const [hStr, mStr] =
                                        flightScheduledAtTime.split(":");
                                      let h = parseInt(hStr, 10);
                                      const ampm = h >= 12 ? "PM" : "AM";
                                      if (h === 0) h = 12;
                                      else if (h > 12) h -= 12;
                                      return `${h}:${mStr} ${ampm}`;
                                    } catch {
                                      return "—";
                                    }
                                  })()
                                : "—"}
                            </div>
                            {flightTerminal && (
                              <div className={styles.flightSummaryTerminal}>
                                Terminal {flightTerminal}
                                {flightGate ? ` · Gate ${flightGate}` : ""}
                              </div>
                            )}
                          </div>

                          <div className={styles.flightSummaryDivider} />

                          <div
                            className={`${styles.flightSummaryTimeBlock} ${styles.flightSummaryTimeBlockRight}`}
                          >
                            <div className={styles.flightSummaryTimeLabel}>
                              Date
                            </div>
                            <div className={styles.flightSummaryTimeValue}>
                              {flightScheduledAtDate
                                ? (() => {
                                    try {
                                      const [, m, d] =
                                        flightScheduledAtDate.split("-");
                                      return `${m}/${d}`;
                                    } catch {
                                      return "—";
                                    }
                                  })()
                                : "—"}
                            </div>
                          </div>
                        </div>

                        {flightScheduledAtDate && (
                          <div className={styles.flightSummaryDate}>
                            {(() => {
                              try {
                                const d = new Date(
                                  flightScheduledAtDate + "T00:00:00",
                                );
                                return d.toLocaleDateString("en-US", {
                                  month: "short",
                                  day: "numeric",
                                  year: "numeric",
                                });
                              } catch {
                                return flightScheduledAtDate;
                              }
                            })()}
                          </div>
                        )}
                      </div>
                    )}
                    <div
                      style={{
                        borderTop: "1px solid rgba(0,0,0,0.1)",
                        marginTop: 12,
                        paddingTop: 12,
                      }}
                    />
                    <SummaryRow
                      label='Estimate'
                      value={
                        selectedVehicle?.callForPricing
                          ? "To be quoted"
                          : `$${centsToUsd(estimateCents)}`
                      }
                      strong
                    />
                    {selectedVehicle?.callForPricing ? (
                      <div className='miniNote'>
                        This vehicle requires a custom quote. Submit your
                        request and we&apos;ll contact you with pricing, or call
                        us directly.
                      </div>
                    ) : (
                      <div className='miniNote'>
                        This is an estimate. We confirm your final price when we
                        approve your request, before you pay anything.
                        {(route?.stops?.length ?? 0) > 0 && (
                          <strong>
                            {" "}
                            Includes {formatUsd(stopsCents)} surcharge for{" "}
                            {route?.stops?.length ?? 0} extra stop
                            {(route?.stops?.length ?? 0) > 1 ? "s" : ""}.
                          </strong>
                        )}
                      </div>
                    )}
                  </div>

                  {/* ─── Included with your ride (airport rides) ─── */}
                  {isAirportService && (
                    <div className={`box ${styles.includedBox}`}>
                      <div
                        className='cardTitle h5'
                        style={{ marginBottom: 12 }}
                      >
                        Included with your ride
                      </div>
                      <ul className={styles.includedList}>
                        {includedFor(rideKind).map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                      <div className='miniNote' style={{ marginTop: 12 }}>
                        {CANCELLATION_POLICY} {CANCELLATION_POLICY_DETAIL}
                      </div>
                    </div>
                  )}

                  {/* ─── Add-ons the service offers (set in the admin) ─── */}
                  <AddonPicker
                    addons={selectedService?.addons}
                    picks={addonPicks}
                    onChange={setAddonPicks}
                    title='Add to your ride'
                  />

                  {/* ─── Saved legs summary (multi-day trip) ─── */}
                  {savedLegs.length > 0 && (
                    <div
                      className='box'
                      style={{ background: "rgba(0,0,0,0.02)" }}
                    >
                      <div
                        className='cardTitle h5'
                        style={{ marginBottom: 12 }}
                      >
                        <span style={{ marginRight: 10 }}>🗓️</span> Your
                        multi-day trip ({savedLegs.length + 1} rides)
                      </div>
                      {savedLegs.map((leg, idx) => (
                        <div
                          key={leg.id}
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "flex-start",
                            padding: "10px 0",
                            borderBottom: "1px solid rgba(0,0,0,0.08)",
                            gap: 12,
                          }}
                        >
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{ fontWeight: 600, fontSize: "1.4rem" }}
                            >
                              Ride {idx + 1}: {leg.serviceName}
                            </div>
                            <div
                              style={{
                                fontSize: "1.3rem",
                                opacity: 0.7,
                                marginTop: 2,
                              }}
                            >
                              {leg.pickupAtDate} @ {leg.pickupAtTime} ·{" "}
                              {leg.vehicleName}
                            </div>
                            <div
                              style={{
                                fontSize: "1.2rem",
                                opacity: 0.6,
                                marginTop: 2,
                              }}
                            >
                              {shortAddress(leg.pickupAddress, 45)} →{" "}
                              {shortAddress(leg.dropoffAddress, 45)}
                            </div>
                          </div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 8,
                              flexShrink: 0,
                            }}
                          >
                            <span
                              style={{ fontWeight: 700, fontSize: "1.4rem" }}
                            >
                              {leg.callForPricing
                                ? "TBD"
                                : `$${centsToUsd(leg.estimateCents)}`}
                            </span>
                            <button
                              type='button'
                              onClick={() => setRemoveLegId(leg.id)}
                              title='Remove this ride'
                              style={{
                                background: "none",
                                border: "none",
                                cursor: "pointer",
                                fontSize: 16,
                                opacity: 0.5,
                                padding: "2px 6px",
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                      <div
                        style={{
                          padding: "10px 0",
                          fontWeight: 600,
                          fontSize: "1.4rem",
                        }}
                      >
                        Ride {savedLegs.length + 1}:{" "}
                        {selectedService?.name ?? "—"}{" "}
                        <span style={{ fontWeight: 400, opacity: 0.7 }}>
                          (this ride)
                        </span>
                        <span style={{ float: "right", fontWeight: 700 }}>
                          {selectedVehicle?.callForPricing
                            ? "TBD"
                            : `$${centsToUsd(estimateCents)}`}
                        </span>
                      </div>
                      <div
                        style={{
                          borderTop: "2px solid rgba(0,0,0,0.12)",
                          marginTop: 8,
                          paddingTop: 12,
                          display: "flex",
                          justifyContent: "space-between",
                          fontWeight: 700,
                          fontSize: "1.6rem",
                        }}
                      >
                        <span>Trip total estimate</span>
                        <span>
                          {savedLegs.some((l) => l.callForPricing) ||
                          selectedVehicle?.callForPricing
                            ? `From $${centsToUsd(groupEstimateTotal)}*`
                            : `$${centsToUsd(groupEstimateTotal)}`}
                        </span>
                      </div>
                    </div>
                  )}

                  {discountRides.some((r) => r.fareCents > 0) ? (
                    <div className={discountStyles.block}>
                      <DiscountCodeField
                        rides={discountRides}
                        ridesKey={discountKey}
                        email={isAuthed ? null : guestEmail}
                        phone={isAuthed ? null : guestPhoneForDiscount}
                        initialCode={initialDiscountCode}
                        applied={discount}
                        onApplied={setDiscount}
                      />
                      {activeDiscount ? (
                        <>
                          <SummaryRow
                            label={`Discount (${activeDiscount.code})`}
                            value={`−$${centsToUsd(activeDiscount.totalCents)}`}
                          />
                          <SummaryRow
                            label={
                              savedLegs.length > 0
                                ? "Trip total after discount"
                                : "Estimate after discount"
                            }
                            value={`$${centsToUsd(
                              Math.max(
                                0,
                                (savedLegs.length > 0
                                  ? groupEstimateTotal
                                  : estimateCents) - activeDiscount.totalCents,
                              ),
                            )}`}
                            strong
                          />
                        </>
                      ) : null}
                    </div>
                  ) : null}

                  {!isAuthed ? (
                    <div
                      id='wizard-field-contact'
                      className={styles.sectionBox}
                    >
                      <div style={{ display: "grid", gap: 20 }}>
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
                      <Grid2>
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
                      </Grid2>
                    </div>
                  ) : (
                    // For authenticated users:
                    <div
                      id='wizard-field-contact'
                      className={styles.sectionBox}
                    >
                      <div style={{ display: "grid", gap: 8 }}>
                        <label
                          className={labelCx(Boolean(errors.contactPhone))}
                        >
                          Phone number for this trip
                        </label>
                        <input
                          value={formatPhone(watch("contactPhone")) || ""}
                          onChange={(e) => {
                            // Store raw digits only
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
                          Your driver will use this number to contact you about
                          pickup.
                          {phoneWasPrefilled.current &&
                            watch("contactPhone")?.trim() && (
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
                      Special requests (optional)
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
                      placeholder='Wheelchair needs, notes for your chauffeur, anything we should know...'
                    />
                  </div>

                  {/* "Add another ride" button */}
                  {/* <button
                    type='button'
                    onClick={addAnotherRide}
                    className='secondaryBtn'
                    disabled={submitting || submitted}
                    style={{ width: "100%", textAlign: "center" }}
                  >
                    ➕ Add another ride to this trip
                  </button> */}
                  {isAirportService && (
                    <Button
                      type='button'
                      text={
                        rideKind === "airportPickup"
                          ? "Add my ride back to the airport"
                          : "Add my ride back from the airport"
                      }
                      btnType='greenii'
                      onClick={() => {
                        void addReturnRide();
                      }}
                      plus
                    />
                  )}
                  <Button
                    type='button'
                    text='Add another ride to this trip'
                    btnType='greenii'
                    onClick={() => {
                      void addAnotherRide();
                    }}
                    plus
                  />
                  {savedLegs.length === 0 && (
                    <div
                      className='miniNote'
                      style={{ textAlign: "center", marginTop: -4 }}
                    >
                      {isAirportService
                        ? "The ride back keeps your airport and vehicle. You just pick the date and time. "
                        : ""}
                      Need rides on other days? Add them all here and submit as
                      one trip.
                    </div>
                  )}

                  {/* <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <button
                      type='button'
                      onClick={() => setStep(2)}
                      className='secondaryBtn'
                      disabled={submitting || submitted}
                    >
                      Back
                    </button>
                    <button
                      type='button'
                      onClick={handleSubmit}
                      className='primaryBtn'
                      disabled={submitting || submitted}
                    >
                      {submitted
                        ? "Submitted"
                        : submitting
                          ? "Submitting..."
                          : isMultiLeg
                            ? `Submit ${savedLegs.length + 1} rides`
                            : "Submit request"}
                    </button>
                  </div> */}
                  <div
                    className={styles.bottomBtnContainer}
                    style={{ marginTop: "5rem" }}
                  >
                    <Button
                      type='button'
                      text='← Back: Vehicle Details'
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
                              ? `Submit ${savedLegs.length + 1} rides →`
                              : "Submit request →"
                      }
                      btnType='greenReg'
                      onClick={handleSubmit}
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </LayoutWrapper>

      {/* Remove ride confirmation modal */}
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
