import { isRouteErrorResponse } from "react-router";

/**
 * The status text of the App gate's 403: `@poc/fga/react-router.server`'s
 * `appGate` throws it, and an App's error boundary recognises it with
 * {@link isNotPermitted}.
 */
const notPermittedStatusText = "Not permitted";

export function isNotPermitted(error: unknown): boolean {
  return (
    isRouteErrorResponse(error) &&
    error.status === 403 &&
    error.statusText === notPermittedStatusText
  );
}

export function NotPermitted({
  app,
  reason = `Only Administrators can use ${app}.`,
}: {
  app: string;
  reason?: string;
}) {
  return (
    <main className="container mx-auto p-4 pt-16">
      <title>Not permitted</title>
      <h1>Not permitted</h1>
      <p>{reason}</p>
    </main>
  );
}
