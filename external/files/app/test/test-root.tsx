import {
  isRouteErrorResponse,
  Outlet,
  useLocation,
  useRouteError,
} from "react-router";

import { Toasts } from "../components/toasts";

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

export function TestRootError() {
  const error = useRouteError();
  return <h1>{isRouteErrorResponse(error) ? error.status : "Error page"}</h1>;
}
