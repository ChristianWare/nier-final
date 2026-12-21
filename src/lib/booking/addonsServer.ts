// Server side of service add-ons (see ./addons.ts): load a service's
// add-ons and price a ride's stops and chosen add-ons, the same way for
// every booking action (public, admin, corporate, single rides and trips).

import "server-only";
import type { AddonType } from "@prisma/client";
import { db } from "@/lib/db";
import {
  addonsTotalCents,
  priceAddons,
  stopFeeCentsOf,
  type AddonLine,
  type AddonPick,
  type ServiceAddonInfo,
} from "./addons";

const ADDON_SELECT = {
  id: true,
  type: true,
  label: true,
  description: true,
  priceCents: true,
  perItem: true,
  maxQuantity: true,
  toDriver: true,
  active: true,
} as const;

/** A service's active add-ons, in order (for the booking tools). */
export async function loadServiceAddons(
  serviceTypeId: string,
): Promise<ServiceAddonInfo[]> {
  return db.serviceAddon.findMany({
    where: { serviceTypeId, active: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: ADDON_SELECT,
  });
}

/** Add-ons for several services at once, by service id. */
export async function loadAddonsByService(
  serviceTypeIds: string[],
): Promise<Map<string, ServiceAddonInfo[]>> {
  const rows = await db.serviceAddon.findMany({
    where: { serviceTypeId: { in: serviceTypeIds }, active: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { ...ADDON_SELECT, serviceTypeId: true },
  });
  const out = new Map<string, ServiceAddonInfo[]>();
  for (const { serviceTypeId, ...a } of rows) {
    const list = out.get(serviceTypeId) ?? [];
    list.push(a);
    out.set(serviceTypeId, list);
  }
  return out;
}

export type RideExtras = {
  /** Each extra stop's price. */
  stopFeeCents: number;
  stopSurchargeCents: number;
  lines: AddonLine[];
  /** What the add-ons add to the price (waived ones are 0). */
  addonsCents: number;
  /** For booking.create({ data: { addons } }). */
  addonsCreate:
    | {
        create: {
          type: AddonType;
          label: string;
          quantity: number;
          unitPriceCents: number;
          totalPriceCents: number;
          serviceAddonId: string;
          toDriver: boolean;
          waived: boolean;
        }[];
      }
    | undefined;
};

/** Price a ride's extra stops and chosen add-ons from its service's
 *  settings. An error when the service takes no extra stops but some were
 *  added, or a chosen add-on isn't offered. */
export async function resolveRideExtras(input: {
  serviceTypeId: string;
  stopCount: number;
  picks?: AddonPick[] | null;
  allowWaive?: boolean;
}): Promise<({ error: string } & Partial<RideExtras>) | RideExtras> {
  const addons = await loadServiceAddons(input.serviceTypeId);
  const stopFee = stopFeeCentsOf(addons);
  if (input.stopCount > 0 && stopFee == null) {
    return {
      error:
        "This service doesn't take extra stops. Please remove the stops or choose another service.",
    };
  }
  const priced = priceAddons(addons, input.picks, {
    allowWaive: input.allowWaive,
  });
  if (priced.error) return { error: priced.error };
  const stopFeeCents = stopFee ?? 0;
  return {
    stopFeeCents,
    stopSurchargeCents: input.stopCount * stopFeeCents,
    lines: priced.lines,
    addonsCents: addonsTotalCents(priced.lines),
    addonsCreate:
      priced.lines.length > 0
        ? {
            create: priced.lines.map((l) => ({
              type: l.type as AddonType,
              label: l.label,
              quantity: l.quantity,
              unitPriceCents: l.unitPriceCents,
              totalPriceCents: l.totalPriceCents,
              serviceAddonId: l.serviceAddonId,
              toDriver: l.toDriver,
              waived: l.waived,
            })),
          }
        : undefined,
  };
}

export function isExtrasError(
  x: Awaited<ReturnType<typeof resolveRideExtras>>,
): x is { error: string } {
  return "error" in x && typeof x.error === "string";
}
