import { useSyncExternalStore } from "react";

/** Below Tailwind's `sm`, as its `max-sm:` variant has it. */
const narrow = "(width < 40rem)";

const query = () =>
  typeof window.matchMedia === "function"
    ? window.matchMedia(narrow)
    : undefined;

export function useNarrow(): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = query();
      list?.addEventListener("change", changed);
      return () => list?.removeEventListener("change", changed);
    },
    () => query()?.matches ?? false,
    () => false,
  );
}
