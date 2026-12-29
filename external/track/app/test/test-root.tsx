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

export function TestRoot() {
  const { pathname, search } = useLocation();
  return (
    <>
      <Outlet />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}

export function TestRootError() {
  const error = useRouteError();
  if (isNotPermitted(error)) return <NotPermitted app="Track" />;
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <h1>Not found</h1>;
  }
  return <h1>Error page</h1>;
}
