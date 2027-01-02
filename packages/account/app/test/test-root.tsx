import { Toasts } from "@poc/chrome/components/toasts";
import { Outlet, useRevalidator } from "react-router";

/**
 * The root as route tests stub it: the page and the root's toasts, plus a
 * Nudge button that revalidates the page as a Nudge does.
 */
export function TestRoot() {
  const { revalidate } = useRevalidator();
  return (
    <>
      <Outlet />
      <Toasts />
      <button type="button" onClick={() => void revalidate()}>
        Nudge
      </button>
    </>
  );
}
