import { Toasts } from "@poc/chrome/components/toasts";
import { Outlet, useLocation } from "react-router";

export function TestRoot() {
  const { pathname } = useLocation();
  return (
    <>
      <p data-testid="at">{pathname}</p>
      <Outlet />
      <Toasts />
    </>
  );
}
