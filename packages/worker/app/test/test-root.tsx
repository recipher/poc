import { Toasts } from "@poc/chrome/components/toasts";
import { Outlet, useRevalidator } from "react-router";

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
