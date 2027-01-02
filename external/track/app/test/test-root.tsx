import {
  isNotPermitted,
  NotPermitted,
} from "@poc/chrome/components/not-permitted";
import { Toasts } from "@poc/chrome/components/toasts";
import {
  isRouteErrorResponse,
  Outlet,
  useLocation,
  useNavigate,
  useRouteError,
} from "react-router";

export function TestRoot() {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const back = () => void navigate(-1);
  return (
    <>
      <Outlet />
      <Toasts />
      <button type="button" hidden data-testid="back" onClick={back} />
      <p data-testid="location">{pathname + search}</p>
    </>
  );
}

export function TestRootError() {
  const error = useRouteError();
  if (isNotPermitted(error)) return <NotPermitted app="Track" />;
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <h1>Not found</h1>;
  }
  return <h1>Error page</h1>;
}
