// src/lib/booking/partnerVehicles.ts
//
// Vehicles that belong to a partner's own booking tool (We-Ko-Pa Golf Club,
// Denu Hotel & Spa, Sedona Epic Stays). They're booked only on those partner
// pages, or by an admin booking for that partner, so the general booking
// tools never list them.
//
// Partner rates are flat: each partner vehicle's base fare (Admin → Vehicle
// Categories) is the price of the ride, however long the drive is.

export const WEKOPA_VEHICLE_NAMES = [
  "WeKoPa SUV",
  "WeKoPa Van",
  "WeKoPa Mesa SUV",
  "WeKoPa Mesa Van",
];

export const DENU_VEHICLE_NAMES = [
  "Denu SUV",
  "Denu Van",
  "Denu Mesa SUV",
  "Denu Mesa Van",
];

export const SEDONA_VEHICLE_NAMES = [
  "Sedona SUV",
  "Sedona Sprinter",
  "Sedona Mini-Bus 22",
  "Sedona Mini-Bus 28",
];

export const PARTNER_VEHICLE_NAMES = [
  ...WEKOPA_VEHICLE_NAMES,
  ...DENU_VEHICLE_NAMES,
  ...SEDONA_VEHICLE_NAMES,
];

export type PartnerTool = "wekopa" | "denu" | "sedona";

export type PartnerToolInfo = {
  tool: PartnerTool;
  /** The partner's name, as the admin sees it. */
  name: string;
  /** The partner's page on the site. */
  href: string;
  /** Saved on the partner's bookings, so they're easy to spot. */
  eventType: string;
  vehicleNames: string[];
};

/** Every partner with its own booking tool. The admin's "Partner" customer
 *  type lists these. */
export const PARTNER_TOOLS: readonly PartnerToolInfo[] = [
  {
    tool: "wekopa",
    name: "We-Ko-Pa Golf Club",
    href: "/wekopa",
    eventType: "Golf Transfer — We-Ko-Pa",
    vehicleNames: WEKOPA_VEHICLE_NAMES,
  },
  {
    tool: "denu",
    name: "Denū Hotel & Spa",
    href: "/denu-hotel",
    eventType: "Hotel Transfer — Denū Hotel & Spa",
    vehicleNames: DENU_VEHICLE_NAMES,
  },
  {
    tool: "sedona",
    name: "Sedona Epic Stays",
    href: "/sedona-epic-stays",
    eventType: "Airport Transfer — Sedona Epic Stays",
    vehicleNames: SEDONA_VEHICLE_NAMES,
  },
];

export function isPartnerTool(v: unknown): v is PartnerTool {
  return PARTNER_TOOLS.some((p) => p.tool === v);
}

export function partnerToolInfo(
  tool: PartnerTool | null | undefined,
): PartnerToolInfo | null {
  return PARTNER_TOOLS.find((p) => p.tool === tool) ?? null;
}

/** Which partner's booking tool a vehicle belongs to, or null for public. */
export function partnerToolForVehicleName(
  name: string | null | undefined,
): PartnerTool | null {
  if (!name) return null;
  return PARTNER_TOOLS.find((p) => p.vehicleNames.includes(name))?.tool ?? null;
}

/**
 * Can this vehicle be booked from this tool? Partner vehicles only from their
 * own partner's tool (they're often marked inactive on purpose so the public
 * tools never list them); every other vehicle must be active and is never
 * bookable from a partner tool.
 */
export function vehicleAllowedForTool(
  vehicle: { name: string; active: boolean } | null | undefined,
  tool: PartnerTool | null | undefined,
): boolean {
  if (!vehicle) return false;
  const owner = partnerToolForVehicleName(vehicle.name);
  if (owner) return tool === owner;
  return vehicle.active && !tool;
}

/**
 * How a ride is priced: partner vehicles at their flat rate, everything else
 * by the service's own pricing. Partner rates are one price each way, so a
 * long drive (Sky Harbor to Sedona) still costs what the partner page shows.
 */
export function pricingStrategyFor<S extends string>(
  vehicleName: string | null | undefined,
  serviceStrategy: S,
): S | "FLAT" {
  return partnerToolForVehicleName(vehicleName) ? "FLAT" : serviceStrategy;
}

/** Prisma filter for the general booking tools: active, not a partner's. */
export const PUBLIC_VEHICLE_WHERE = {
  active: true,
  name: { notIn: PARTNER_VEHICLE_NAMES },
};
