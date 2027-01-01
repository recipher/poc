import { formatDate } from "@poc/ui/lib/date";

/** `2026-12-25` as `25 Dec`, for a list whose year is already shown. */
export const dayAndMonth = (iso: string) => formatDate(iso, { year: false });

/**
 * A Holiday's Observed date from the one given: none when there's none, or
 * when it's the date itself.
 */
export function observedDate(
  date: string,
  observed: string | null | undefined,
): string | null {
  return observed && observed !== date ? observed : null;
}

/**
 * `2026-12-25` as midnight that day where the browser is, as a calendar's
 * days are.
 */
export function localDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
}
