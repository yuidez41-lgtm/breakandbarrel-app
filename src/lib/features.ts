/**
 * What is switched on right now. Flip a flag to false to hide a module (its code stays here).
 */
export const FEATURES: { orders: boolean; bookings: boolean; shift: boolean } = {
  orders: true, // food and drink orders, walk-in tabs, bar and kitchen queue, menu, table tablets
  bookings: true, // reservations and waitlist
  shift: false, // cash drawer shifts, X and Z reports
};
