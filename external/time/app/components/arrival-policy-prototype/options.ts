/** PROTOTYPE (#802), throwaway: the choices the variants' selects share. */
export const spanUnits = [
  ["weeks", "weeks"],
  ["months", "months"],
  ["years", "years"],
] as const;
export const expiries = [
  ["never", "for good"],
  ["3", "for 3 months"],
  ["12", "for 12 months"],
  ["15", "for 15 months"],
  ["18", "for 18 months"],
  ["24", "for 24 months"],
  ["60", "for 60 months"],
] as const;
export type Expiry = (typeof expiries)[number][0];
export const expiryOf = (months: number | null) =>
  (months === null ? "never" : String(months)) as Expiry;
export const monthsOf = (expiry: Expiry) =>
  expiry === "never" ? null : Number(expiry);
