import { cache } from "react";

import {
  type Asker,
  type CheckClient,
  fgaAsker,
  unavailableAsker,
} from "./asker.ts";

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
