import { useRevalidateOnVisible } from "@poc/auth/react-router";
import {
  isNotPermitted,
  NotPermitted,
} from "@poc/chrome/components/not-permitted";
import { Toasts } from "@poc/chrome/components/toasts";
import {
  isRouteErrorResponse,
  Outlet,
  useLocation,
  useRouteError,
} from "react-router";

export function TestRoot() {
  const { pathname, search } = useLocation();
  useRevalidateOnVisible();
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
  if (isNotPermitted(error)) return <NotPermitted app="Time" />;
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <h1>Not found</h1>;
  }
  return <h1>Error page</h1>;
}
