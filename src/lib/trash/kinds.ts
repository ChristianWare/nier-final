/** What can go in the Trash, as shown on the Trash page. Bookings keep
 *  their own trash (Booking.deletedAt); the rest are TrashItem rows. */
export const TRASH_KINDS = {
  booking: { label: "Booking", plural: "Bookings", href: "/admin/bookings/" },
  user: { label: "User", plural: "Users", href: "/admin/users/" },
  driver: { label: "Driver", plural: "Drivers", href: "/admin/drivers/" },
  corporateAccount: {
    label: "Corporate account",
    plural: "Corporate accounts",
    href: "/admin/corporate/",
  },
  corporateInquiry: {
    label: "Corporate inquiry",
    plural: "Corporate inquiries",
    href: "/admin/corporate/inquiries/",
  },
  invoice: { label: "Invoice", plural: "Invoices", href: "/admin/invoices/" },
  discountCode: {
    label: "Discount code",
    plural: "Discount codes",
    href: "/admin/discount-codes/",
  },
  service: { label: "Service", plural: "Services", href: "/admin/services/" },
  vehicleCategory: {
    label: "Vehicle category",
    plural: "Vehicle categories",
    href: "/admin/vehicle-categories/",
  },
  vehicle: { label: "Vehicle", plural: "Vehicles", href: "/admin/vehicles/" },
  airport: { label: "Airport", plural: "Airports", href: "/admin/airports/" },
} as const;

export type TrashKind = keyof typeof TRASH_KINDS;
export type ItemKind = Exclude<TrashKind, "booking">;

export const isTrashKind = (v: string): v is TrashKind => v in TRASH_KINDS;
