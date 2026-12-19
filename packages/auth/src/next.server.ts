/**
 * `@poc/auth`'s Next.js adapter, on the server (ADR 0009): the core's
 * sign-in requirement as a step of an App's proxy, which hands the route the
 * User in a request header, and its `/auth/*` handler as a route handler.
 */
import {
  impersonationHeader,
  type ProxyResult,
  type ProxyStep,
  userHeader,
} from "@poc/frame/next.server";

import {
  appAuthOptions,
  type AuthLinks,
  type AuthOptions,
  createAuthClient,
  handleAuth,
  type ImpersonationState,
  maintenanceStep,
  requireSignIn,
  type User,
} from "./core/auth";
import { maintenanceReader } from "./maintenance";

export {
  type AuthLinks,
  type AuthOptions,
  type AuthRole,
  type ImpersonationState,
  impersonatable,
  impersonationOptions,
  type User,
} from "./core/auth";

/**
 * A value as a header value: JSON, percent-encoded, since a header takes
 * only Latin-1 and a name may not be.
 */
function encode(value: unknown) {
  return value ? encodeURIComponent(JSON.stringify(value)) : "";
}

function decode<T>(value: string | null): T | undefined {
  return value ? (JSON.parse(decodeURIComponent(value)) as T) : undefined;
}

/**
 * The signed-in User, from the request headers the proxy handed on: in the
 * root layout (`getUser(await headers())`) or a route handler
 * (`getUser(request.headers)`). Always there past the sign-in step, except
 * on `/auth/*`, which needs no User.
 */
export function getUser(headers: Headers): User | undefined {
  return decode<User>(headers.get(userHeader));
}

/**
 * A page's Impersonation (ADR 0015), for the Shell header, from the request
 * headers the proxy handed on: whether "Sign in as…" is offered, and the
 * Impersonator while one is running, when {@link getUser} is the
 * Impersonated User. Not offered, and no Impersonator, where the sign-in
 * step handed on none.
 */
export function getImpersonation(headers: Headers): ImpersonationState {
  return (
    decode<ImpersonationState>(headers.get(impersonationHeader)) ?? {
      offered: false,
    }
  );
}

/**
 * Sign-in for one package, as its own Auth0 client (ADR 0004): the proxy
 * step that requires it on every request, and the `/auth/*` handler. Without
 * all its links, both say sign-in isn't configured.
 */
export function createAuth(options: AuthOptions) {
  const client = createAuthClient(options);

  const maintenance = options.maintenance ?? maintenanceReader();
  const underMaintenance = maintenanceStep({ ...options, maintenance });

  /**
   * First in the proxy, before Isolation, sign-in and framing
   * (`proxySteps`, from `@poc/frame/next.server`). Under Maintenance (ADR
   * 0048), every request gets 503 and the maintenance page. Next's own fetch
   * of a page, given something other than its server components, loads it
   * as a document.
   */
  const closedStep: ProxyStep = async (): Promise<ProxyResult> => {
    const closed = await underMaintenance();
    return closed ? { response: closed } : {};
  };

  /**
   * In the proxy, after the maintenance step and Isolation, and before
   * framing. Hands the route the User (the Impersonated User, while an
   * Impersonation is running: ADR 0015), or sends a signed-out request to
   * sign in. `/auth/*` passes through, with no User.
   *
   * A signed-out data request (`Sec-Fetch-Dest: empty`: a route handler's
   * `fetch`, or Next's own fetch of a page's server components) gets a 401,
   * on which the page reloads the document, and Next's router loads a page
   * it can't read as a document anyway. Either load then signs in at the top
   * level or silently in a frame. A form posted as a document goes back to
   * its page.
   */
  const step: ProxyStep = async (request) => {
    const result = await requireSignIn(client, request, {
      reloadDocument: (page) =>
        request.headers.get("Sec-Fetch-Dest") === "empty"
          ? Response.json({ error: "sign-in required" }, { status: 401 })
          : Response.redirect(page, 303),
    });
    if (result.kind === "respond") return { response: result.response };
    const signedIn = result.kind === "signed-in" ? result : undefined;
    return {
      requestHeaders: new Headers({
        [userHeader]: encode(signedIn?.user),
        [impersonationHeader]: encode(signedIn?.impersonation),
      }),
    };
  };

  return {
    maintenanceStep: closedStep,
    step,
    /**
     * Answers a request to `/auth/*`: the `app/auth/[...path]/route.ts`
     * route handler's `GET` and `POST`.
     */
    handler: (request: Request) => handleAuth(client, request),
    /**
     * Auth0's sign-out for the Shell's client, back to the Shell's `/`:
     * where the window on top goes to finish an abandoned sign-out (ADR
     * 0005). For the App's Bridge, in `@poc/frame`'s `FrameOptions`. An
     * Isolated App's is its own client's, back to its own `/`.
     */
    signOutUrl: client?.signOutUrl,
    /**
     * The Maintenance switch the maintenance step checks (ADR 0048), for the
     * root layout: in Isolation, it shows the banners for what's planned
     * (`maintenance.plannedFor(slug)`, ADR 0054).
     */
    maintenance,
  };
}

type Env = Record<string, string | undefined>;

/**
 * An App's sign-in. Its own URL is `APP_URL`; it may return to the Shell's
 * origin, which frames it, and finishes a sign-out back to the Shell's `/`,
 * both from `SHELL_URL`. Given `isolated` (the App runs in Isolation), it's
 * an Isolated App: it returns only to its own origin, and signs out itself
 * (ADR 0006).
 */
export function appAuth(
  name: string,
  links: AuthLinks & { isolated: boolean },
  env: Env = process.env,
) {
  return createAuth(appAuthOptions(name, links, env));
}
