import {
  isRouteErrorResponse,
  Outlet,
  useLocation,
  useRouteError,
} from "react-router";

/** The root, as route tests stub it: the page, and the address it's at. */
export function TestRoot() {
  const { pathname, search } = useLocation();
  return (
    <>
      <Outlet />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}

/** Its error boundary: the status thrown, or a plain error page. */
export function TestRootError() {
  const error = useRouteError();
  return <h1>{isRouteErrorResponse(error) ? error.status : "Error page"}</h1>;
}
