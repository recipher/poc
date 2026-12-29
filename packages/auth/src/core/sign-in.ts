import type { ImpersonationState } from "@poc/frame/impersonation";
import { signInUrl } from "@poc/frame/message";

import { type Client, RecordError, type SignedIn } from "./client";
import { newJar, withCookies } from "./cookies";
import type { IssuedCredential } from "./credential";
import {
  notConfiguredPage,
  originRefused,
  recordUnavailable,
  redirect,
  signInPage,
} from "./pages";
import type { User } from "./user";

/** What a framework tells the sign-in requirement about a request. */
export type RequestInFramework = {
  /**
   * The page the request is for, where sign-in comes back to and a data
   * request reloads: for React Router, a data request's URL without its
   * `.data` suffix or `_routes`. The request's own URL without one.
   */
  page?: URL;
  /**
   * Whether it's a data request rather than a page load. Without one, a
   * request is for data if the browser says so (`Sec-Fetch-Dest: empty`).
   */
  isData?: boolean;
  /**
   * The framework's answer to a data request or a form that has to sign in:
   * something that makes the browser reload the document at `page`.
   */
  reloadDocument: (page: URL) => Response;
};

/**
 * What the sign-in requirement says about a request: it's signed in, as
 * this User (the Impersonated User, while an Impersonation is running); it's
 * for `/auth/*`, which needs no User; or it's answered with `response`, and
 * goes no further.
 */
export type SignInRequirement =
  | {
      kind: "signed-in";
      /** The Session's id: the ID token's `sid`, shared by every package. */
      sid: string;
      user: User;
      impersonation: ImpersonationState;
      /**
       * Records the Session as signed out everywhere, by its `sid` (ADR
       * 0005), for a change that its claims no longer fit, such as the
       * User's email (ADR 0031). Rejects if the record can't be written.
       */
      end: () => Promise<void>;
      /**
       * When the Session's own User last signed in at Auth0 (the ID token's
       * `auth_time`), if Auth0 said: it does when asked to sign in again.
       */
      signedInAt?: Date;
      /**
       * A credential proving the Session's own User to the App `app` (ADR
       * 0091), good for a minute, or why there's none: only the Shell signs
       * them, and not for a Session without an ID token.
       */
      credentialFor: (app: string) => Promise<IssuedCredential>;
    }
  | { kind: "auth-route" }
  | { kind: "respond"; response: Response };

/**
 * How a signed-out request goes to sign in, by what asked for it:
 *
 * - A top-level page load goes to this package's sign-in, coming back to
 *   the page.
 * - A framed page load (a framed App, or a Bridged Shell) signs in silently,
 *   since Auth0's page can't be framed. Its hops send no Location reports.
 * - A data request or form submission reloads the document at the page it
 *   was going to, which then signs in as a page load does: at the top
 *   level, or silently in a frame. Sending it straight to sign-in would put
 *   Auth0's page in a framed App's frame, where it refuses to show. A form's
 *   input is lost.
 *
 * An Isolated App, which has no Shell to ask, signs in at the top level even
 * when framed: it lets nothing frame it anyway (ADR 0006).
 */
function signInFor(
  client: Client,
  request: Request,
  { page, isData, reloadDocument }: Required<RequestInFramework>,
) {
  const dest = request.headers.get("Sec-Fetch-Dest");
  if (
    client.can.silentSignIn &&
    request.method === "GET" &&
    dest === "iframe"
  ) {
    return redirect(`${signInUrl("", page.href)}&prompt=none`);
  }
  if (request.method === "GET" && !isData) {
    return signInPage(page.href);
  }
  return reloadDocument(page);
}

/** The methods that only read, so may come from any origin. */
const reads = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The sign-in every page requires: the User from the request's Session (the
 * Impersonated User, while an Impersonation is running), or the way to sign
 * in. An ended Session's cookie is cleared on the way, the sign-out record or
 * the Impersonation record being unreadable answers 503, and `/auth/*` needs
 * no User. A request with a Session that isn't a read is refused with a 403
 * unless it comes from the package's own origin, so no other site's page can
 * act for the User.
 * Without `client` (sign-in isn't configured) it refuses every request.
 */
export async function requireSignIn(
  client: Client | undefined,
  request: Request,
  framework: RequestInFramework,
): Promise<SignInRequirement> {
  if (!client) return { kind: "respond", response: notConfiguredPage() };
  if (new URL(request.url).pathname.startsWith("/auth/")) {
    return { kind: "auth-route" };
  }

  const jar = newJar(request);
  let session: SignedIn | undefined;
  try {
    session = await client.signedIn(jar);
  } catch (error) {
    if (error instanceof RecordError) {
      return { kind: "respond", response: recordUnavailable(error.cause) };
    }
    throw error;
  }
  if (session) {
    if (!reads.has(request.method) && !client.fromOwnOrigin(request)) {
      return { kind: "respond", response: originRefused(request) };
    }
    const { sid, user, impersonated, signedInAt } = session;
    return {
      kind: "signed-in",
      sid,
      user: impersonated ?? user,
      impersonation: {
        offered: await client.offersImpersonation(session),
        ...(impersonated && { impersonator: user }),
      },
      end: () => client.record.end(sid),
      credentialFor: (app) => client.credentialFor(session, app),
      ...(signedInAt && { signedInAt }),
    };
  }

  const how = {
    page: framework.page ?? new URL(request.url),
    isData:
      framework.isData ?? request.headers.get("Sec-Fetch-Dest") === "empty",
    reloadDocument: framework.reloadDocument,
  };
  return {
    kind: "respond",
    response: withCookies(signInFor(client, request, how), jar),
  };
}
