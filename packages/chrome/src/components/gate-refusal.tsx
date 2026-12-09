import { useRevalidator } from "react-router";

import { FgaUnavailable, isFgaUnavailable } from "./fga-unavailable";
import { isNotPermitted, NotPermitted } from "./not-permitted";

/**
 * Whether a route's error is the App gate's (`@poc/fga/react-router.server`'s
 * `appGate`): its 403 for a User FGA says may not view the App, or its 503
 * when FGA doesn't answer. A gated App's error boundary shows
 * {@link GateRefusal} for it, in place of any page.
 */
export function isGateRefusal(error: unknown): boolean {
  return isNotPermitted(error) || isFgaUnavailable(error);
}

/**
 * What a gated React Router App's error boundary shows for the App gate's
 * refusal ({@link isGateRefusal}): `NotPermitted`, with `reason` if given,
 * or, while FGA doesn't answer, `FgaUnavailable`, whose Try again
 * revalidates. `app` is the App's label.
 */
export function GateRefusal({
  error,
  app,
  reason,
}: {
  error: unknown;
  app: string;
  reason?: string;
}) {
  const { revalidate, state } = useRevalidator();
  if (isFgaUnavailable(error)) {
    return (
      <FgaUnavailable
        app={app}
        onRetry={() => void revalidate()}
        retrying={state === "loading"}
      />
    );
  }
  return <NotPermitted app={app} reason={reason} />;
}
