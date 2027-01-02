import {
  isNotPermitted,
  NotPermitted,
} from "@poc/chrome/components/not-permitted";
import { isRouteErrorResponse, Outlet, useRouteError } from "react-router";

export function TestRoot() {
  return <Outlet />;
}

export function TestRootError() {
  const error = useRouteError();
  if (isNotPermitted(error)) return <NotPermitted app="Expenses" />;
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <h1>Not found</h1>;
  }
  return <h1>Error page</h1>;
}
