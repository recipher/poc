import { Outlet, useLocation } from "react-router";

import { Toasts } from "../components/toasts";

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
