import { useRevalidator } from "react-router";

import { FgaUnavailable, isFgaUnavailable } from "./fga-unavailable";
import { isNotPermitted, NotPermitted } from "./not-permitted";

export function isGateRefusal(error: unknown): boolean {
  return isNotPermitted(error) || isFgaUnavailable(error);
}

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
