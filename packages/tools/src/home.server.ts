import type { CheckedCredential } from "@poc/auth/react-router.server";
import { FgaUnavailable } from "@poc/fga";
import {
  createContext,
  type MiddlewareFunction,
  type RouterContextProvider,
} from "react-router";

import {
  credentialEndpoints,
  json,
  noCredential,
  refusedWith,
  unavailable,
} from "./endpoint.server.ts";
import { isHomePath } from "./envelope.ts";

/**
 * Whether this request's User came from Home's credential. Only the wrapped
 * sign-in sets it, having checked one, so a request that reached the route
 * any other way (by a Session, as `/home.data`) is refused by the route
 * itself. The Tools never read it.
 */
const homeCheckedContext = createContext(false);

/** What an App's loader gives of a request to `GET /home`. */
interface HomeRequest {
  request: Request;
  context: Readonly<RouterContextProvider>;
}

/**
 * An App's `GET /home`: what Home's server reads of it for a User, with
 * Home's own credential alone (ADR 0107), which `checkHomeCredential` checks.
 * It answers with what `read` gives, as JSON, and otherwise with the
 * envelope's errors, a 403 for a User who isn't `permitted`: left out,
 * anyone is, and `read` decides what they get.
 *
 * It wraps the same three of the root's middleware as `toolEndpoints`, around
 * the Tools' own if the App has them, at `/home` and nowhere else:
 * `maintenance`, `signIn` and `gate`, which asks nothing, as `permitted` is
 * asked in place of the App gate. `route("home", …)` serves it, exporting
 * `export const loader = home.loader;`. The Tools never take Home's
 * credential, nor this the Shell's or the gateway's.
 */
export function homeEndpoint({
  slug,
  checkHomeCredential,
  permitted,
  read,
  log = (message) => console.warn(message),
}: {
  slug: string;
  checkHomeCredential: (credential: string) => Promise<CheckedCredential>;
  permitted?: (context: Readonly<RouterContextProvider>) => Promise<boolean>;
  read: (home: HomeRequest) => unknown;
  log?: (message: string) => void;
}) {
  const { at, maintenance, signIn } = credentialEndpoints({
    what: `${slug}'s /home`,
    isTheirs: isHomePath,
    check: checkHomeCredential,
    accepted: (context) => context.set(homeCheckedContext, true),
    log,
  });
  const straightOn: MiddlewareFunction<Response> = (_, next) => next();

  return {
    maintenance,
    signIn,
    gate: at(straightOn),

    /** The endpoint's route module. */
    loader: async ({ request, context }: HomeRequest): Promise<Response> => {
      if (!context.get(homeCheckedContext)) return noCredential();
      try {
        if (permitted && !(await permitted(context))) {
          return refusedWith(403, { error: "not_permitted" });
        }
        return json(await read({ request, context }));
      } catch (error) {
        if (!(error instanceof FgaUnavailable)) throw error;
        return unavailable();
      }
    },
  };
}
