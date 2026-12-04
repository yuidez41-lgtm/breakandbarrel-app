/* eslint-disable @next/next/no-img-element */
import type { MenuItem } from "@/lib/types";
import { catIcon } from "./menuIcons";
import { cx } from "./ui";

/** The item's photo (added in Settings > Menu), or a plain category icon in small staff lists. */
export function FoodArt({ item, className = "" }: { item: Pick<MenuItem, "category" | "photo">; className?: string }) {
  if (item.photo) return <img src={item.photo} alt="" className={cx("object-cover", className)} />;
  const Ic = catIcon(item.category);
  return <span className={cx("grid place-items-center bg-amber/12 text-amber", className)}><Ic size={20} strokeWidth={1.7} /></span>;
}
