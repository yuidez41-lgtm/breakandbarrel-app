import { Beer, CircleDot, CupSoda, Drumstick, Martini, Soup, UtensilsCrossed, type LucideIcon } from "lucide-react";

/** A picture for each menu category; anything new gets the cutlery icon. */
const ICONS: Record<string, LucideIcon> = { Beer, Liquor: Martini, Drinks: CupSoda, Pulutan: Drumstick, Food: Soup, Rentals: CircleDot };
export const catIcon = (category: string): LucideIcon => ICONS[category] ?? UtensilsCrossed;
