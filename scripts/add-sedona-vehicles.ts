// scripts/add-sedona-vehicles.ts
//
// Adds the four Sedona Epic Stays vehicles used by /sedona-epic-stays and by
// admin bookings for that partner, with the flat rates from Barry
// (Phoenix Sky Harbor ↔ Sedona, each way):
//
//   Sedona SUV           7 passengers    $715
//   Sedona Sprinter      13 passengers   $930
//   Sedona Mini-Bus 22   22 passengers   $985
//   Sedona Mini-Bus 28   28 passengers   $1,045
//
//   npx tsx scripts/add-sedona-vehicles.ts
//
// They're added inactive, like the other partner vehicles, so the main
// booking tools never list them. A vehicle that already exists is left as it
// is, so prices changed later in Admin → Vehicle Categories are kept. Safe to
// run more than once.

import { config } from "dotenv";
import { PrismaClient } from "@prisma/client";

config({ path: ".env.local" });
config();

const VEHICLES = [
  {
    name: "Sedona SUV",
    description: "Executive SUV · Sky Harbor ↔ Sedona flat rate",
    capacity: 7,
    luggageCapacity: 6,
    baseFareCents: 71500,
    sortOrder: 900,
  },
  {
    name: "Sedona Sprinter",
    description: "13-passenger Sprinter · Sky Harbor ↔ Sedona flat rate",
    capacity: 13,
    luggageCapacity: 12,
    baseFareCents: 93000,
    sortOrder: 901,
  },
  {
    name: "Sedona Mini-Bus 22",
    description: "22-passenger mini-bus · Sky Harbor ↔ Sedona flat rate",
    capacity: 22,
    luggageCapacity: 22,
    baseFareCents: 98500,
    sortOrder: 902,
  },
  {
    name: "Sedona Mini-Bus 28",
    description: "28-passenger mini-bus · Sky Harbor ↔ Sedona flat rate",
    capacity: 28,
    luggageCapacity: 28,
    baseFareCents: 104500,
    sortOrder: 903,
  },
];

async function main() {
  const db = new PrismaClient();
  try {
    for (const v of VEHICLES) {
      const existing = await db.vehicle.findFirst({ where: { name: v.name } });
      if (existing) {
        console.log(
          `${v.name}: already there ($${(existing.baseFareCents / 100).toFixed(0)}), left as is.`,
        );
        continue;
      }
      await db.vehicle.create({
        data: {
          ...v,
          active: false,
          perMileCents: 0,
          perMinuteCents: 0,
          perHourCents: 0,
        },
      });
      console.log(`${v.name}: added at $${(v.baseFareCents / 100).toFixed(0)}.`);
    }
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
