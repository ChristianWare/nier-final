// scripts/setup-addons.ts
//
// One-off setup for service add-ons (Admin → Services → a service →
// Add-ons). Extra stops used to be $15 everywhere, built into the code; now
// each service has its own "Extra stop" price, and a service without one
// takes no extra stops. This keeps today's behaviour and adds Meet & Greet:
//
//   - Every service that isn't hourly gets "Extra stop" at $15 per stop
//     (unless it already has one).
//   - Every airport-pickup service gets "Meet & Greet" at $15, paid to the
//     driver in full (unless it already has one).
//
//   Report only (changes nothing):   npx tsx scripts/setup-addons.ts
//   Write the add-ons:               npx tsx scripts/setup-addons.ts --apply
//
// Safe to run more than once. Prices can be changed in the admin afterwards.
// Uses DATABASE_URL from .env.local (or .env).

import { config } from "dotenv";
import { PrismaClient } from "@prisma/client";

config({ path: ".env.local" });
config();

const STOP_CENTS = 1500;
const MEET_GREET_CENTS = 1500;

async function main() {
  const apply = process.argv.includes("--apply");
  const db = new PrismaClient();
  try {
    const services = await db.serviceType.findMany({
      orderBy: { sortOrder: "asc" },
      select: {
        id: true,
        name: true,
        pricingStrategy: true,
        airportLeg: true,
        addons: { select: { type: true } },
      },
    });

    const todo: {
      serviceTypeId: string;
      service: string;
      what: string;
      data: Parameters<typeof db.serviceAddon.create>[0]["data"];
    }[] = [];

    for (const s of services) {
      const has = (t: string) => s.addons.some((a) => a.type === t);
      if (s.pricingStrategy !== "HOURLY" && !has("EXTRA_STOP")) {
        todo.push({
          serviceTypeId: s.id,
          service: s.name,
          what: "Extra stop, $15.00 per stop",
          data: {
            serviceTypeId: s.id,
            type: "EXTRA_STOP",
            label: "Extra stop",
            priceCents: STOP_CENTS,
            perItem: true,
            maxQuantity: 1,
            toDriver: false,
            active: true,
            sortOrder: 0,
          } as any,
        });
      }
      if (s.airportLeg === "PICKUP" && !has("MEET_GREET")) {
        todo.push({
          serviceTypeId: s.id,
          service: s.name,
          what: "Meet & Greet, $15.00, goes to the driver",
          data: {
            serviceTypeId: s.id,
            type: "MEET_GREET",
            label: "Meet & Greet",
            description:
              "Your chauffeur meets you inside baggage claim with a name sign.",
            priceCents: MEET_GREET_CENTS,
            perItem: false,
            maxQuantity: 1,
            toDriver: true,
            active: true,
            sortOrder: 1,
          } as any,
        });
      }
    }

    if (todo.length === 0) {
      console.log("Every service is already set up. Nothing to do.");
      return;
    }

    console.log(`${todo.length} add-on(s) to set up:\n`);
    for (const t of todo) console.log(`  ${t.service}: ${t.what}`);

    if (!apply) {
      console.log(
        "\nReport only. Nothing was changed. Re-run with --apply to add them.",
      );
      return;
    }
    for (const t of todo) await db.serviceAddon.create({ data: t.data });
    console.log(`\nAdded ${todo.length} add-on(s).`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
