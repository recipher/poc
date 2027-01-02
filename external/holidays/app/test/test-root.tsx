import { Toasts } from "@poc/chrome/components/toasts";
import { Outlet, useLocation, useNavigate } from "react-router";

/**
 * The root as route tests stub it: the page, the root's toasts, and the
 * address the page is at, for `location()`. The button stands for the
 * browser's own Back, for `pressBack()`.
 */
export function TestRoot() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <Outlet />
      <Toasts />
      <p data-testid="location">{pathname + search}</p>
      <button
        hidden
        data-testid="browser-back"
        onClick={() => void navigate(-1)}
      />
    </>
  );
}
