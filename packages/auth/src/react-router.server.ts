/**
 * `@poc/auth`'s React Router adapter, on the server (ADR 0009): the core's
 * sign-in requirement as root middleware that puts the User in context, and
 * its `/auth/*` handler as a route module's loader and action.
 */
import {
  createContext,
  type MiddlewareFunction,
  redirectDocument,
  type RouterContextProvider,
} from "react-router";

import {
  appAuthOptions,
  type AuthLinks,
  type AuthOptions,
  type CheckedCredential,
  createAuthClient,
  handleAuth,
  type ImpersonationState,
  type IssuedCredential,
  maintenanceStep,
  notConfiguredCheck,
  requireSignIn,
  shellAuthOptions,
  type User,
} from "./core/auth";
import { maintenanceReader } from "./maintenance";

export {
  type AuthLinks,
  type AuthOptions,
  type AuthRole,
  type CheckedCredential,
  type CredentialRefusal,
  credentialOptions,
  type ImpersonationCandidate,
  type ImpersonationState,
  impersonatable,
  impersonationOptions,
  type IssuedCredential,
  type User,
} from "./core/auth";

/** Where the middleware puts the User for loaders and actions. */
export const userContext = createContext<User>();

/**
 * The signed-in User, in a loader or action. Always there past the auth
 * middleware, which lets no signed-out request through.
 */
export function getUser(context: Readonly<RouterContextProvider>): User {
  return context.get(userContext);
}

/** Where the middleware puts the request's Impersonation state. */
export const impersonationContext = createContext<ImpersonationState>({
  offered: false,
});

/**
 * A page's Impersonation (ADR 0015), for the Shell header: whether "Sign in as…"
 * is offered, and the Impersonator while one is running, when
 * {@link getUser} is the Impersonated User.
 */
export function getImpersonation(
  context: Readonly<RouterContextProvider>,
): ImpersonationState {
  return context.get(impersonationContext);
}

/**
 * Where the middleware puts the Session's `sid`: null until it does (React
 * Router reads an `undefined` default as none, and throws).
 */
export const sidContext = createContext<string | null>(null);

/**
 * The request's Session id (the ID token's `sid`, which a sign-out records as
 * ended, ADR 0005), in a loader or action: undefined where no Session was
 * found, such as a route that lets a signed-out request through, or a tool
 * endpoint the MCP gateway called (ADR 0101). For keying
 * what happens in a Session, such as its Page views (ADR 0037).
 */
export function getSid(
  context: Readonly<RouterContextProvider>,
): string | undefined {
  return context.get(sidContext) ?? undefined;
}

/** Where the middleware puts when the Session's User last signed in. */
export const signedInAtContext = createContext<Date | undefined>(undefined);

/**
 * When the Session's own User last signed in at Auth0 (the ID token's
 * `auth_time`), in a loader or action: undefined when Auth0 didn't say,
 * which it does after `signInAgainUrl`'s sign-in. Before a change to the
 * User's own sign-in, such as their email (ADR 0031), an App asks for a
 * recent one.
 */
export function getSignedInAt(
  context: Readonly<RouterContextProvider>,
): Date | undefined {
  return context.get(signedInAtContext);
}

/** Where the middleware puts the way to end the request's Session. */
export const endSessionContext = createContext<() => Promise<void>>();

/**
 * Ends the request's Session everywhere, in a loader or action: records its
 * `sid` as signed out (ADR 0005), so every package treats it as signed out
 * on its next request. For a change the Session's claims no longer fit,
 * such as the User's email (ADR 0031). The window on top then goes to
 * Auth0's sign-out (`signOutUrl`) to end Auth0's own session. Rejects if
 * the record can't be written. Only a package granted writes on the record
 * may (`@poc/auth/infra`'s `recordActions`).
 */
export function endSession(
  context: Readonly<RouterContextProvider>,
): Promise<void> {
  return context.get(endSessionContext)();
}

/** Where the middleware puts the way to sign a credential for an App. */
export const credentialContext =
  createContext<(app: string) => Promise<IssuedCredential>>();

/**
 * A credential that proves the request's signed-in User to the App `app`
 * (ADR 0091), in a loader or action of the Shell's or Home's (ADR 0107),
 * whose credential an App takes only where it reads for Home: good for a
 * minute and for that App on this stage alone, so one is signed for each call. During an
 * Impersonation it's the Impersonator's, and the App finds the Impersonated
 * User itself. `unavailable` with `no-id-token` for a Session from before
 * the package kept ID tokens, which gets one by signing in again, and with
 * `not-configured` in a package without a signing key, which is every one
 * but the Shell and Home. Never log it, store it or show it to a model.
 */
export function credentialFor(
  context: Readonly<RouterContextProvider>,
  app: string,
): Promise<IssuedCredential> {
  return context.get(credentialContext)(app);
}

/**
 * Root middleware, right after the auth middleware, that hands each page's
 * User and context to `use`, such as to set the App's data for the request.
 * It skips `/auth/*`, which the auth middleware lets through signed out, so
 * has no User.
 */
export function withUser(
  use: (user: User, context: Readonly<RouterContextProvider>) => void,
): MiddlewareFunction<Response> {
  return ({ url, context }, next) => {
    if (!url.pathname.startsWith("/auth/")) use(getUser(context), context);
    return next();
  };
}

/**
 * Sign-in for one package, as its own Auth0 client (ADR 0004): the
 * middleware that requires it on every page, and the `/auth/*` handler.
 * Without all its links, both say sign-in isn't configured. With them, the
 * middleware that shuts the package under Maintenance (ADR 0048), which
 * needs no links.
 */
export function createAuth(options: AuthOptions) {
  const client = createAuthClient(options);
  const handler = (request: Request) => handleAuth(client, request);
  const handle = ({ request }: { request: Request }) => handler(request);
  const maintenance = options.maintenance ?? maintenanceReader();
  const underMaintenance = maintenanceStep({ ...options, maintenance });

  /**
   * First in the root's middleware, before Isolation, sign-in and framing.
   * Under Maintenance (ADR 0048), answers every request with 503 and the
   * maintenance page; a data request, whose answer must be React Router's
   * own, reloads its page's document, which gets it. Otherwise lets the
   * request on.
   */
  const maintenanceMiddleware: MiddlewareFunction<Response> = async (
    { request, url },
    next,
  ) => {
    const closed = await underMaintenance();
    if (!closed) return next();
    return new URL(request.url).pathname.endsWith(".data")
      ? redirectDocument(url.pathname + url.search)
      : closed;
  };

  /**
   * In the root's middleware, after `maintenanceMiddleware` and Isolation:
   * puts the User in context, or sends a signed-out request to sign in.
   * `/auth/*` passes through untouched.
   */
  const middleware: MiddlewareFunction<Response> = async (
    { request, url, context },
    next,
  ) => {
    const result = await requireSignIn(client, request, {
      // React Router's URL for the request: a data request's URL without
      // its `.data` suffix or `_routes`.
      page: url,
      isData:
        request.headers.get("Sec-Fetch-Dest") === "empty" ||
        new URL(request.url).pathname.endsWith(".data"),
      reloadDocument: (page) => redirectDocument(page.pathname + page.search),
    });
    if (result.kind === "respond") return result.response;
    if (result.kind === "signed-in") {
      context.set(userContext, result.user);
      context.set(impersonationContext, result.impersonation);
      context.set(signedInAtContext, result.signedInAt);
      context.set(sidContext, result.sid);
      context.set(endSessionContext, result.end);
      context.set(credentialContext, result.credentialFor);
    }
    return next();
  };

  return {
    maintenanceMiddleware,
    middleware,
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
    signOutUrl: client?.signOutUrl,
    /**
     * Checks a credential the Shell signed for this App (ADR 0091): the
     * User to act as and the Session's `sid`, as a page's request gives
     * them, with the Impersonator during an Impersonation, or why it's
     * refused. Or one the MCP gateway signed (ADR 0101): the User alone. It
     * refuses every one where sign-in isn't configured, or the App has no
     * stage or public key. Never log the credential.
     */
    checkCredential: (credential: string): Promise<CheckedCredential> =>
      (client?.checkCredential ?? notConfiguredCheck)(credential),
    /**
     * Checks a credential Home signed for this App (ADR 0107), for an
     * endpoint that only Home reads: it gives what `checkCredential` does for
     * the Shell's, which refuses Home's, as this refuses the Shell's. It
     * refuses every one where the App has no `HomeCredential` link. Never log
     * the credential.
     */
    checkHomeCredential: (credential: string): Promise<CheckedCredential> =>
      (client?.checkHomeCredential ?? notConfiguredCheck)(credential),
    /**
     * The Maintenance switch `maintenanceMiddleware` checks (ADR 0048), for a
     * loader: the Shell's root marks each App under Maintenance in its
     * navigation by `maintenance.apps()`.
     */
    maintenance,
  };
}

type Env = Record<string, string | undefined>;

/**
 * An App's sign-in. Its own URL is `APP_URL`; it may return to the Shell's
 * origin, which frames it, and finishes a sign-out back to the Shell's `/`,
 * both from `SHELL_URL`. Given `isolated` (the App runs in Isolation:
 * `isolated()` from `@poc/frame/isolation.server`), it's an Isolated App: it
 * returns only to its own origin, and signs out itself (ADR 0006).
 */
export function appAuth(
  name: string,
  links: AuthLinks & { isolated: boolean },
  env: Env = process.env,
) {
  return createAuth(appAuthOptions(name, links, env));
}

/**
 * The Shell's sign-in. Its own URL is `SHELL_URL`; it may return to each
 * App's origin in `appUrls`, for a Bridged Shell's own sign-in on an Own URL.
 */
export function shellAuth(
  links: AuthLinks & { appUrls: string[] },
  env: Env = process.env,
) {
  return createAuth(shellAuthOptions(links, env));
}
