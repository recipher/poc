import { useSyncExternalStore } from "react";

/** From `xl` up, where My time off's panel sits beside the calendar. */
export const wide = "(min-width: 80rem)";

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
