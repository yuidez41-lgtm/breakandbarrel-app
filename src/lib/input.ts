/**
 * Keeps wrong characters out of number and phone boxes, whether typed or pasted.
 * Use as `onInput`: it runs before `onChange`, which then reads the cleaned text.
 */
type Box = { currentTarget: { value: string } };
const keep = (clean: (s: string) => string) => (e: Box) => {
  const next = clean(e.currentTarget.value);
  if (next !== e.currentTarget.value) e.currentTarget.value = next;
};

export const only = {
  /** peso amounts and quantities: digits and one decimal point ("1,500" becomes 1500) */
  money: keep((s) => {
    const [whole, ...rest] = s.replace(/[^\d.]/g, "").split(".");
    return rest.length ? `${whole}.${rest.join("")}` : whole;
  }),
  whole: keep((s) => s.replace(/\D/g, "")),
  phone: keep((s) => s.replace(/[^\d+() -]/g, "").slice(0, 18)),
  /** payment reference numbers */
  ref: keep((s) => s.replace(/[^a-zA-Z0-9 -]/g, "").slice(0, 30)),
};

/** a blank phone is allowed; anything typed must look like a real number */
export const phoneOk = (s: string) => {
  const n = s.replace(/\D/g, "").length;
  return !s.trim() || (n >= 7 && n <= 13);
};
