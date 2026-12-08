import { useEffect, useRef } from "react";
import { useRevalidator } from "react-router";

export { signInAgainUrl } from "./core/sign-in-again";

/** At most one revalidation this often, in milliseconds. */
const interval = 60 * 1000;

/**
 * Revalidates the page's loaders when it becomes visible again, at most
 * about once a minute, so the auth middleware catches a Session signed out
 * in another tab as soon as this one is looked at (ADR 0005). In each
 * package's root component.
 */
export function useRevalidateOnVisible() {
  const { revalidate } = useRevalidator();
  const last = useRef<number | undefined>(undefined);

  useEffect(() => {
    function onChange() {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (last.current !== undefined && now - last.current < interval) return;
      last.current = now;
      void revalidate();
    }
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [revalidate]);
}
