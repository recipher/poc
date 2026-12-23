import {
  isNotPermitted,
  NotPermitted,
} from "@poc/chrome/components/not-permitted";
import {
  isRouteErrorResponse,
  Outlet,
  useLocation,
  useRouteError,
} from "react-router";

/**
 * The root as route tests stub it: the page, and the address the page is
 * at, for `location()`.
 */
export function TestRoot() {
  const { pathname, search } = useLocation();
  return (
    <>
      <Outlet />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}

/**
 * The root's error boundary as route tests stub it: Not permitted, as the
 * root shows it, Not found for a 404, or else a plain error page.
 */
export function TestRootError() {
  const error = useRouteError();
  if (isNotPermitted(error)) return <NotPermitted app="Track" />;
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <h1>Not found</h1>;
  }
  return <h1>Error page</h1>;
}
