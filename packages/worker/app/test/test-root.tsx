import { Outlet, useRevalidator } from "react-router";

import { Toasts } from "../components/toasts";

export function TestRoot() {
  const { revalidate } = useRevalidator();
  return (
    <>
      <Outlet />
      <Toasts />
      <button type="button" onClick={() => void revalidate()}>
        Nudge
      </button>
    </>
  );
}
