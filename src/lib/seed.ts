import type { DB, MenuItem } from "./types";

const m = (
  id: string,
  name: string,
  category: string,
  price: number,
  station: MenuItem["station"] = "kitchen",
  stock?: number
): MenuItem => ({ id, name, category, price, station, stock, active: true });

// Placeholder rates & menu — owner edits these in Settings after the discovery visit.
export function seedDB(): DB {
  const tables = Array.from({ length: 10 }, (_, i) => ({
    id: `t${i + 1}`,
    number: i + 1,
    name: `Table ${i + 1}`,
    group: i < 8 ? "Standard" : "VIP",
    ratePlanId: i < 8 ? "rp-std" : "rp-vip",
  }));
  return {
    settings: {
      businessName: "Break & Barrel",
      address: "Billiards & Resto Bar",
      phone: "",
      receiptFooter: "Thank you! Follow us on Facebook: /breakandbar",
      nextBillNo: 1,
      scDiscountPct: 20,
      soundOn: true,
    },
    staff: [
      { id: "s1", name: "Owner", role: "owner", pin: "1234" },
      { id: "s2", name: "Manager", role: "manager", pin: "2222" },
      { id: "s3", name: "Cashier", role: "cashier", pin: "1111" },
      { id: "s4", name: "Waiter", role: "waiter", pin: "3333" },
    ],
    ratePlans: [
      { id: "rp-std", name: "Standard", hourlyRate: 150, minimumMins: 30, roundingMins: 15, graceMins: 5 },
      { id: "rp-vip", name: "VIP", hourlyRate: 250, minimumMins: 60, roundingMins: 30, graceMins: 5 },
      { id: "rp-hh", name: "Happy Hour", hourlyRate: 100, minimumMins: 30, roundingMins: 15, graceMins: 5 },
    ],
    tables,
    sessions: [],
    tabs: [],
    orders: [],
    menu: [
      m("m1", "San Miguel Pale Pilsen", "Beer", 70, "bar", 120),
      m("m2", "Red Horse 500ml", "Beer", 90, "bar", 120),
      m("m3", "San Mig Light", "Beer", 75, "bar", 120),
      m("m4", "Beer Bucket (6)", "Beer", 380, "bar", 30),
      m("m5", "Emperador Light", "Liquor", 150, "bar"),
      m("m6", "Tanduay Rhum (shot)", "Liquor", 60, "bar"),
      m("m7", "Fundador (bottle)", "Liquor", 650, "bar"),
      m("m8", "Softdrink", "Drinks", 45, "bar", 100),
      m("m9", "Iced Tea", "Drinks", 60, "bar"),
      m("m10", "Bottled Water", "Drinks", 30, "bar", 100),
      m("m11", "Sisig", "Pulutan", 220),
      m("m12", "Chicharon Bulaklak", "Pulutan", 200),
      m("m13", "Chicken Wings (6)", "Pulutan", 230),
      m("m14", "Nachos", "Pulutan", 180),
      m("m15", "French Fries", "Pulutan", 120),
      m("m16", "Tapsilog", "Food", 150),
      m("m17", "Chicken Adobo + Rice", "Food", 160),
      m("m18", "Burger + Fries", "Food", 190),
      m("m19", "Cue Rental", "Rentals", 30, "none"),
      m("m20", "Chalk", "Rentals", 20, "none"),
      m("m21", "Ball Set Deposit", "Rentals", 100, "none"),
    ],
    bills: [],
    shifts: [],
    reservations: [],
    audit: [],
  };
}
