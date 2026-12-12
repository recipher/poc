import {
  isNotPermitted,
  NotPermitted,
} from "@poc/chrome/components/not-permitted";
import { Outlet, useLocation, useRouteError } from "react-router";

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

/**
 * The root's error boundary as route tests stub it: Not permitted, as the
 * root shows it, or else a plain error page.
 */
export function TestRootError() {
  const error = useRouteError();
  if (isNotPermitted(error)) return <NotPermitted app="Entities" />;
  return <h1>Error page</h1>;
}
