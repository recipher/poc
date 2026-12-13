import { useSyncExternalStore } from "react";

/** From `xl` up, where My time's panel sits beside the calendar. */
export const wide = "(min-width: 80rem)";
/** From `md` up, where a sheet comes from the right, not the bottom. */
export const medium = "(min-width: 48rem)";

/** Whether `query` matches: true where it can't be told, as in tests. */
export function useMatches(query: string) {
  return useSyncExternalStore(
    (changed) => {
      const list = window.matchMedia?.(query);
      list?.addEventListener("change", changed);
      return () => list?.removeEventListener("change", changed);
    },
    () => window.matchMedia?.(query).matches ?? true,
    () => true,
  );
}
