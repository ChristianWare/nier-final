// scripts/repair-assigned-statuses.ts
//
// One-off fix for rides that show "Confirmed" though a driver is on them.
// Before a fix to the payment steps, a payment always set a ride to
// Confirmed, so a ride whose driver was picked before the customer paid
// lost its "Driver assigned". Now a paid ride with a driver says Driver
// assigned (src/lib/booking/statusAfterPayment.ts).
//
//   Report only (changes nothing):   npx tsx scripts/repair-assigned-statuses.ts
//   Write the corrections:           npx tsx scripts/repair-assigned-statuses.ts --apply
//
// Only rides on "Confirmed" with a driver are changed (to "Driver assigned"),
// each with a timeline entry saying why. Rides that are underway, completed,
// cancelled or otherwise over are left alone. Safe to run more than once.
// Uses DATABASE_URL from .env.local (or .env).

import { config } from "dotenv";
import { PrismaClient } from "@prisma/client";

config({ path: ".env.local" });
config();

async function main() {
  const apply = process.argv.includes("--apply");
  const db = new PrismaClient();
  try {
    const rides = await db.booking.findMany({
      where: {
        status: "CONFIRMED",
        deletedAt: null,
        assignment: { isNot: null },
      },
      orderBy: { pickupAt: "asc" },
      select: {
        id: true,
        pickupAt: true,
        guestName: true,
        user: { select: { name: true, email: true } },
        assignment: { select: { driver: { select: { name: true } } } },
      },
    });

    if (rides.length === 0) {
      console.log("No Confirmed rides have a driver on them. Nothing to do.");
      return;
    }

    console.log(
      `${rides.length} ride(s) say Confirmed but have a driver, so should say Driver assigned:\n`,
    );
    for (const r of rides) {
      const who =
        r.user?.name?.trim() || r.guestName?.trim() || r.user?.email || "Guest";
      console.log(
        `  #${r.id.slice(0, 8).toUpperCase()}  ${r.pickupAt.toISOString().slice(0, 16).replace("T", " ")} UTC  ${who}  (driver: ${r.assignment?.driver?.name ?? "?"})`,
      );
    }

    if (!apply) {
      console.log(
        "\nReport only. Nothing was changed. Re-run with --apply to write the corrections.",
      );
      return;
    }

    let fixed = 0;
    for (const r of rides) {
      // Only if it's still Confirmed at this moment.
      const res = await db.booking.updateMany({
        where: { id: r.id, status: "CONFIRMED" },
        data: { status: "ASSIGNED" },
      });
      if (res.count === 0) continue;
      fixed += 1;
      await db.bookingStatusEvent.create({
        data: {
          bookingId: r.id,
          status: "ASSIGNED",
          eventType: "STATUS_CHANGE",
          metadata: {
            previousStatus: "CONFIRMED",
            newStatus: "ASSIGNED",
            note: "Corrected: a driver was already assigned when the ride was paid",
            repair: "repair-assigned-statuses",
          },
        },
      });
    }
    console.log(`\nChanged ${fixed} ride(s) to Driver assigned.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
