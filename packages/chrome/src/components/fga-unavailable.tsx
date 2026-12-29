import { Button } from "@poc/ui/components/button";
import { isRouteErrorResponse } from "react-router";

/**
 * The status text of a gate's 503 when FGA didn't answer: `@poc/fga/react-router.server`'s
 * `appGate` and `mayView` throw it, and an App's error boundary recognises it with
 * {@link isFgaUnavailable}.
 */
const fgaUnavailableStatusText = "FGA is unavailable";

export function isFgaUnavailable(error: unknown): boolean {
  return (
    isRouteErrorResponse(error) &&
    error.status === 503 &&
    error.statusText === fgaUnavailableStatusText
  );
}

/** Shown in place of a gated App while FGA doesn't answer (ADR 0036): never Not permitted. */
export function FgaUnavailable({
  app,
  onRetry,
  retrying = false,
}: {
  app: string;
  onRetry: () => void;
  retrying?: boolean;
}) {
  const heading = `${app} couldn’t check your access`;
  return (
    <main className="container mx-auto p-4 pt-16">
      <title>{heading}</title>
      <h1>{heading}</h1>
      <p>
        {`FGA, which decides who can use ${app}, didn’t answer. Try again in a moment.`}
      </p>
      <Button className="mt-4" disabled={retrying} onClick={onRetry}>
        Try again
      </Button>
    </main>
  );
}
