import { createClient } from "./client";
import { createHandler } from "./handler";
import { createMiddleware } from "./middleware";
import { dynamoSignOutRecord, type SignOutRecord } from "./sign-out-record";

export { getUser, type User } from "./user";

/**
 * Whether a package is the Shell or an App. It says whose sign-in a framed
 * callback asks its parent for when silent sign-in fails, and:
 *
 * - The Shell alone signs out, with `POST /auth/logout` (ADR 0005). Its own
 *   URL's `/` is where Auth0's sign-out returns.
 * - An App finishes an abandoned sign-out at Auth0, back to the Shell's `/`:
 *   `shellUrl` is its `SHELL_URL`.
 */
export type AuthRole =
  { kind: "shell" } | { kind: "app"; shellUrl: string | undefined };

/** What a package's root passes in. The library never reads links itself. */
export type AuthOptions = {
  /** The package's name, which names its cookies: `poc_<name>_session`. */
  name: string;
  /** The package's own URL. */
  url: string | undefined;
  /** The Shell, or an App. */
  role: AuthRole;
  /** Origins besides its own that `returnTo` may point at. */
  returnToOrigins?: string[];
  /** `Resource.Auth0`, when linked. */
  auth0: { domain: string; shellClientId: string } | undefined;
  /** `Resource.<Package>Auth`, when linked. */
  client:
    | { clientId: string; clientSecret: string; cookieSecret: string }
    | undefined;
  /** `Resource.SignOutRecord`, when linked. */
  signOutRecord: { name: string } | undefined;
  /** Stands in for Auth0 in unit tests. */
  customFetch?: typeof fetch;
  /** Stands in for the sign-out record's table in unit tests. */
  record?: SignOutRecord;
};

/**
 * Sign-in for one package, as its own Auth0 client (ADR 0004): the
 * middleware that requires it on every page, and the `/auth/*` handler.
 * Without all its links, both say sign-in isn't configured.
 */
export function createAuth(options: AuthOptions) {
  const { url, auth0, client, signOutRecord } = options;
  const record =
    options.record ??
    (signOutRecord ? dynamoSignOutRecord(signOutRecord) : undefined);
  const configured =
    url && auth0 && client && record
      ? createClient({ ...options, url, auth0, client, record })
      : undefined;

  return {
    /**
     * First in the root's middleware. Puts the User in context, or sends a
     * signed-out request to sign in. `/auth/*` passes through untouched.
     */
    middleware: createMiddleware(configured),
    /** The `/auth/*` splat route's loader and action. */
    handler: createHandler(configured),
    /**
     * Auth0's sign-out for the Shell's client, coming back to the Shell's
     * `/`: where the window on top goes to finish an abandoned sign-out (ADR
     * 0005). For the Shell's framed Apps and each App's Bridge, in
     * `@poc/frame`.
     */
    signOutUrl: configured?.signOutUrl,
  };
}
