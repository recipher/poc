import { Toasts } from "@poc/chrome/components/toasts";
import {
  isRouteErrorResponse,
  Outlet,
  useLocation,
  useNavigationType,
  useRouteError,
} from "react-router";

export function TestRoot() {
  const { pathname, search } = useLocation();
  const navigated = useNavigationType();
  return (
    <>
      <Outlet />
      <Toasts />
      <p data-testid="location" data-navigated={navigated}>
        {pathname + search}
      </p>
    </>
  );
}

export function TestRootError() {
  const error = useRouteError();
  return <h1>{isRouteErrorResponse(error) ? error.status : "Error page"}</h1>;
}
