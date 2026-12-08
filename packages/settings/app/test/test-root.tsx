import { Outlet, useLocation } from "react-router";

/**
 * Stands in for the root in page tests: the page, and its path in
 * `data-testid="at"`, as the App would report its Location.
 */
export function TestRoot() {
  const { pathname } = useLocation();
  return (
    <>
      <p data-testid="at">{pathname}</p>
      <Outlet />
    </>
  );
}
