/**
 * What is switched on right now. The shop is launching with billiard tables only;
 * flip a flag to true to bring that module back (its code is still here).
 */
export const FEATURES: { orders: boolean; bookings: boolean; shift: boolean } = {
  orders: false, // food and drink orders, walk-in tabs, bar and kitchen queue, menu
  bookings: false, // reservations and waitlist
  shift: false, // cash drawer shifts, X and Z reports
};
