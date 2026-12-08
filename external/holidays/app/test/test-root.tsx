import { Outlet, useLocation } from "react-router";

import { Toasts } from "../components/toasts";

/**
 * The root as route tests stub it: the page, the root's toasts, and the
 * address the page is at, for `location()`.
 */
export function TestRoot() {
  const { pathname, search } = useLocation();
  return (
    <>
      <Outlet />
      <Toasts />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}
