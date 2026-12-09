import { useSyncExternalStore } from "react";

/** Below Tailwind's `sm`, as its `max-sm:` variant has it. */
const narrow = "(width < 40rem)";

const query = () =>
  typeof window.matchMedia === "function"
    ? window.matchMedia(narrow)
    : undefined;

/**
 * Whether the screen is narrower than Tailwind's `sm`, where the panel fills
 * the screen and has no Minimise. False on the server.
 */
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
