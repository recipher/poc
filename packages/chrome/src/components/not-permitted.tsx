/**
 * The status text of the App gate's 403: `@poc/fga/react-router.server`'s
 * `appGate` throws it, and an App's error boundary recognises it with
 * {@link isNotPermitted}.
 */
const notPermittedStatusText = "Not permitted";

/**
 * Reads the error response by its shape, as Access, which has no React
 * Router, draws `NotPermitted` from this file.
 */
export function isNotPermitted(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    "statusText" in error &&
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
