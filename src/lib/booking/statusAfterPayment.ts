// The status a ride moves to when it's paid for (online, by card or in cash,
// on its own or as part of a trip).
//
//   - Already underway or over (en route, arrived, in progress, completed,
//     cancelled, no-show, refunded, declined): it keeps its status.
//   - Otherwise it's booked: "Driver assigned" when a driver is on it, else
//     "Confirmed". Before, a payment always said Confirmed, so a ride whose
//     driver was picked before the customer paid lost its "Driver assigned".

import type { BookingStatus } from "@prisma/client";

const KEEP: BookingStatus[] = [
  "EN_ROUTE",
  "ARRIVED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
  "NO_SHOW",
  "REFUNDED",
  "PARTIALLY_REFUNDED",
  "DECLINED",
];

export function statusAfterPayment(
  current: BookingStatus | string,
  hasDriver: boolean,
): BookingStatus {
  if (KEEP.includes(current as BookingStatus)) return current as BookingStatus;
  return hasDriver ? "ASSIGNED" : "CONFIRMED";
}
