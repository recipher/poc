import {
  isNotPermitted,
  NotPermitted,
} from "@poc/chrome/components/not-permitted";
import { Toasts } from "@poc/chrome/components/toasts";
import { Outlet, useLocation, useRouteError } from "react-router";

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
  if (isNotPermitted(error)) return <NotPermitted app="Entities" />;
  return <h1>Error page</h1>;
}
