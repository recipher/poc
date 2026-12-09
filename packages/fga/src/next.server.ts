// `@poc/fga/next.server`: the asker for a Next.js App, Access (ADR 0036).
// Server-only.

import { cache } from "react";

import {
  type Asker,
  type CheckClient,
  FgaUnavailable,
  fgaAsker,
} from "./asker.ts";

/**
 * Asking FGA from a Next.js server, through `client` (`fgaClient` of the
 * App's `Fga` link), or none on a stage without FGA, where every question
 * throws `FgaUnavailable`: FGA's silence is never a "no".
 */
export function nextFga(
  client: CheckClient | undefined,
  { log = console.error }: { log?: (message: string) => void } = {},
) {
  return {
    /**
     * The asker bound to `email`, the request's User (`getUser`'s, the
     * Impersonated User's while an Impersonation runs). Memoised with
     * React's `cache()`, so a request's layout and pages share one asker,
     * and so its answers. Outside a render, such as in a route handler,
     * each call gives a new one: make one per request.
     */
    asker: cache((email: string): Asker => {
      if (client) return fgaAsker({ client, email, log });
      return unavailableAsker(log);
    }),
  };
}

/** An asker for a stage without FGA: every question throws. */
function unavailableAsker(log: (message: string) => void): Asker {
  const unavailable = (call: string) => {
    log(`FGA ${call}: no Fga link, so FGA is unavailable.`);
    return Promise.reject(new FgaUnavailable("FGA isn't configured."));
  };
  return {
    check: () => unavailable("check"),
    can: () => unavailable("can"),
    visibleApps: () => unavailable("visibleApps"),
  };
}
