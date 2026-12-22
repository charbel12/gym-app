/** Color names, each a token the interface already has. */
export const CLASS_COLORS = {
  brand: "bg-brand",
  ink: "bg-ink",
  info: "bg-info",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
} as const;

export type ClassColor = keyof typeof CLASS_COLORS;

/** Cancelling a booking keeps the credit inside this window before the class. */
export const FREE_CANCEL_HOURS = 4;

export const BOOKING_LABELS = {
  booked: "Booked",
  waitlist: "Waiting",
  attended: "Attended",
  no_show: "Did not come",
  cancelled: "Cancelled",
} as const;

export type BookingStatus = keyof typeof BOOKING_LABELS;

/** Holding a place in the class. */
export const HOLDS_PLACE: BookingStatus[] = ["booked", "attended", "no_show"];
