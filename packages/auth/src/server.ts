import { isolated } from "@poc/frame/isolation.server";

import { createClient } from "./client";
import { createHandler } from "./handler";
import { createMiddleware } from "./middleware";
import { dynamoSignOutRecord, type SignOutRecord } from "./sign-out-record";

export { getUser, type User } from "./user";

/**
 * Whether a package is the Shell, an App, or an App in Isolation. It says
 * whose sign-in a framed callback asks its parent for when silent sign-in
 * fails, and:
 *
 * - The Shell signs out, with `POST /auth/logout` (ADR 0005). Its own URL's
 *   `/` is where Auth0's sign-out returns.
 * - An App can't sign out, and finishes an abandoned sign-out at Auth0, back
 *   to the Shell's `/`: `shellUrl` is its `SHELL_URL`.
 * - An Isolated App (ADR 0006) has no Shell. It always signs in at the top
 *   level, and signs out itself, with `POST /auth/logout` as the Shell does,
 *   but at Auth0 as its own client, back to its own `/`.
 */
export type AuthRole =
  | { kind: "shell" }
  | { kind: "app"; shellUrl: string | undefined }
  | { kind: "isolated-app" };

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
  const handler = createHandler(configured);
  const handle = ({ request }: { request: Request }) => handler(request);

  return {
    /**
     * First in the root's middleware. Puts the User in context, or sends a
     * signed-out request to sign in. `/auth/*` passes through untouched.
     */
    middleware: createMiddleware(configured),
    /** Answers a request to `/auth/*`. */
    handler,
    /**
     * The `/auth/*` splat route module's loader and action:
     * `export const loader = auth.route.loader;` and the same for `action`.
     * (React Router can't strip a destructured export from the client build.)
     */
    route: { loader: handle, action: handle },
    /**
     * Auth0's sign-out for the Shell's client, coming back to the Shell's
     * `/`: where the window on top goes to finish an abandoned sign-out (ADR
     * 0005). For the Shell's framed Apps and each App's Bridge, in
     * `@poc/frame`. An Isolated App's is its own client's, back to its own
     * `/`.
     */
    signOutUrl: configured?.signOutUrl,
  };
}

/**
 * A package's links, which it reads itself with `"X" in Resource ? … :
 * undefined` (an absent link is `undefined`), and the unit tests' stand-ins.
 */
export type AuthLinks = Pick<
  AuthOptions,
  "auth0" | "client" | "signOutRecord" | "customFetch" | "record"
>;

type Env = Record<string, string | undefined>;

/**
 * An App's sign-in. Its own URL is `APP_URL`; it may return to the Shell's
 * origin, which frames it, and finishes a sign-out back to the Shell's `/`,
 * both from `SHELL_URL`. In Isolation (`POC_ISOLATED=1` on a dev server,
 * which `dev` stands in for in tests) it's an Isolated App: it returns only
 * to its own origin, and signs out itself (ADR 0006).
 */
export function appAuth(
  name: string,
  links: AuthLinks,
  env: Env = process.env,
  dev: boolean = import.meta.env.DEV,
) {
  const url = env.APP_URL;
  if (isolated(env, dev)) {
    return createAuth({ ...links, name, url, role: { kind: "isolated-app" } });
  }
  const shellUrl = env.SHELL_URL;
  return createAuth({
    ...links,
    name,
    url,
    role: { kind: "app", shellUrl },
    returnToOrigins: shellUrl ? [shellUrl] : [],
  });
}

/**
 * The Shell's sign-in. Its own URL is `SHELL_URL`; it may return to each
 * App's origin in `appUrls`, for a Bridged Shell's own sign-in on an Own URL.
 */
export function shellAuth(
  { appUrls, ...links }: AuthLinks & { appUrls: string[] },
  env: Env = process.env,
) {
  return createAuth({
    ...links,
    name: "shell",
    url: env.SHELL_URL,
    role: { kind: "shell" },
    returnToOrigins: appUrls,
  });
}
