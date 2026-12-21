// Service add-ons: the extras a customer can choose on a service (Meet &
// Greet, child seats…), each with a price, and the price of an extra stop.
// Set per service in the admin (Services → a service → Add-ons). Used by
// the booking tools in the browser and by the booking actions on the server,
// so both price a ride the same way.
//
//   - An add-on is charged once per ride, or per item with a quantity.
//   - "Extra stop" (type EXTRA_STOP) is the price of each stop on the route.
//     A service without an active one doesn't take extra stops.
//   - An add-on marked "goes to the driver" is paid to the driver in full,
//     not counted in their percentage.
//   - The admin can waive an add-on on a ride: it's listed, but costs $0.

export type AddonKind =
  "MEET_GREET" | "CHILD_SEAT" | "EXTRA_STOP" | "WHEELCHAIR" | "OTHER";

/** A service's add-on, as the booking tools receive it. */
export type ServiceAddonInfo = {
  id: string;
  type: AddonKind | string;
  label: string;
  description: string | null;
  priceCents: number;
  perItem: boolean;
  maxQuantity: number;
  toDriver: boolean;
  active?: boolean;
};

/** What the customer (or admin) chose. */
export type AddonPick = {
  serviceAddonId: string;
  quantity?: number;
  /** Admin booking tool only. */
  waived?: boolean;
};

/** A chosen add-on, priced. */
export type AddonLine = {
  serviceAddonId: string;
  type: AddonKind | string;
  label: string;
  quantity: number;
  unitPriceCents: number;
  /** 0 when waived. */
  totalPriceCents: number;
  toDriver: boolean;
  waived: boolean;
};

const isActive = (a: ServiceAddonInfo) => a.active !== false;

/** The service's extra-stop price, or null when it takes no extra stops. */
export function stopFeeCentsOf(
  addons: ServiceAddonInfo[] | null | undefined,
): number | null {
  const stop = (addons ?? []).find(
    (a) => a.type === "EXTRA_STOP" && isActive(a),
  );
  return stop ? Math.max(0, stop.priceCents) : null;
}

/** The add-ons a customer can choose (everything but the stop price). */
export function choosableAddons(
  addons: ServiceAddonInfo[] | null | undefined,
): ServiceAddonInfo[] {
  return (addons ?? []).filter((a) => a.type !== "EXTRA_STOP" && isActive(a));
}

/** Price the picks against the service's add-ons. Unknown or inactive
 *  add-ons are an error (the page is out of date); waiving is only allowed
 *  when `allowWaive` (the admin). */
export function priceAddons(
  addons: ServiceAddonInfo[] | null | undefined,
  picks: AddonPick[] | null | undefined,
  opts: { allowWaive?: boolean } = {},
): { lines: AddonLine[]; error?: string } {
  const offered = new Map(choosableAddons(addons).map((a) => [a.id, a]));
  const lines: AddonLine[] = [];
  const seen = new Set<string>();
  for (const pick of picks ?? []) {
    if (!pick?.serviceAddonId || seen.has(pick.serviceAddonId)) continue;
    seen.add(pick.serviceAddonId);
    const a = offered.get(pick.serviceAddonId);
    if (!a) {
      return {
        lines: [],
        error:
          "An add-on you chose isn't offered on this service anymore. Please review your choices.",
      };
    }
    const max = a.perItem ? Math.max(1, a.maxQuantity) : 1;
    const quantity = Math.min(
      max,
      Math.max(1, Math.floor(Number(pick.quantity ?? 1)) || 1),
    );
    const waived = Boolean(opts.allowWaive && pick.waived);
    const unit = Math.max(0, a.priceCents);
    lines.push({
      serviceAddonId: a.id,
      type: a.type,
      label: a.label,
      quantity,
      unitPriceCents: unit,
      totalPriceCents: waived ? 0 : unit * quantity,
      toDriver: a.toDriver,
      waived,
    });
  }
  return { lines };
}

/** What the chosen add-ons add to the price. */
export function addonsTotalCents(
  lines: { totalPriceCents: number }[] | null | undefined,
): number {
  return (lines ?? []).reduce((s, l) => s + Math.max(0, l.totalPriceCents), 0);
}

/** "Meet & Greet", "Child seat × 2". */
export function addonLineLabel(line: {
  label?: string | null;
  type?: string | null;
  quantity?: number | null;
}): string {
  const name =
    line.label?.trim() ||
    (line.type === "MEET_GREET"
      ? "Meet & Greet"
      : line.type === "CHILD_SEAT"
        ? "Child seat"
        : line.type === "EXTRA_STOP"
          ? "Extra stop"
          : "Add-on");
  const q = line.quantity ?? 1;
  return q > 1 ? `${name} × ${q}` : name;
}

/** "+$15.00" or "$10.00 each". */
export function addonPriceLabel(a: {
  priceCents: number;
  perItem: boolean;
}): string {
  const usd = `$${(Math.max(0, a.priceCents) / 100).toFixed(2)}`;
  return a.perItem ? `${usd} each` : `+${usd}`;
}

/** The lines a price breakdown shows for a booking's add-ons. */
export function addonBreakdownLines(
  addons:
    | {
        label: string | null;
        type: string;
        quantity: number;
        totalPriceCents: number;
        waived?: boolean | null;
      }[]
    | null
    | undefined,
): { label: string; amountCents: number; waived: boolean }[] {
  return (addons ?? []).map((a) => ({
    label: `${addonLineLabel(a)}${a.waived ? " (waived)" : ""}`,
    amountCents: a.waived ? 0 : a.totalPriceCents,
    waived: Boolean(a.waived),
  }));
}
