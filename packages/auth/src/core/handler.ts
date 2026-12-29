import type { Client, SignInState } from "./client";
import { newJar, withCookies } from "./cookies";
import { handleImpersonation } from "./impersonation-routes";
import {
  continuePage,
  notConfiguredPage,
  originRefused,
  recordUnavailable,
  redirect,
  signInButtonPage,
  signInFailed,
  signInRequiredPage,
  signOutFailed,
  signOutRequiredPage,
} from "./pages";

/** How Auth0 answers a silent sign-in it can't finish without the User. */
const silentRefusals = new Set([
  "login_required",
  "consent_required",
  "interaction_required",
]);

function isSilentRefusal(error: unknown) {
  // `TokenByCodeError`, which `auth0-server-js` doesn't export.
  const { code, cause } = (error ?? {}) as {
    code?: unknown;
    cause?: { error?: unknown };
  };
  return (
    code === "token_by_code_error" &&
    typeof cause?.error === "string" &&
    silentRefusals.has(cause.error)
  );
}

/**
 * `GET /auth/login?returnTo=…[&prompt=none|&reauthenticate=1]`: starts
 * signing in at Auth0, silently with `prompt=none`, except in an Isolated
 * App, which has no parent to ask when a silent sign-in is refused. With
 * `reauthenticate=1` (`signInAgainUrl`), Auth0 asks for the password
 * again, however recent its Session, and never silently.
 */
async function login(client: Client, request: Request) {
  const { searchParams } = new URL(request.url);
  const returnTo = client.safeReturnTo(searchParams.get("returnTo"));
  const reauthenticate = searchParams.get("reauthenticate") === "1";
  const silent =
    !reauthenticate &&
    client.can.silentSignIn !== undefined &&
    searchParams.get("prompt") === "none";
  const jar = newJar(request);
  const appState: SignInState = {
    returnTo,
    ...(silent && { silent }),
    ...(reauthenticate && { reauthenticate }),
  };
  const authorize = await client.startSignIn(appState, jar);
  return withCookies(redirect(authorize.href), jar);
}

/** `GET /auth/callback`: finishes signing in, and goes back. */
async function callback(client: Client, request: Request) {
  const jar = client.callbackJar(request);
  const { search } = new URL(request.url);

  // How this sign-in started, read up front: Auth0's refusal leaves it
  // unread.
  const started = await client.startedSignIn(jar);

  let returnTo: string;
  let silent: boolean;
  try {
    const { appState, sid } = await client.finishSignIn(search, jar);
    // The middleware would clear a Session without one, and send it
    // straight back here.
    if (!sid) throw new Error("Auth0's ID token has no sid");

    // Auth0 kept a Session alive that was signed out, because the sign-out
    // was abandoned on its way there. Signing in to it would undo the
    // sign-out, so set no cookie and finish it instead.
    let ended: boolean;
    try {
      ended = await client.record.hasEnded(sid);
    } catch (error) {
      return recordUnavailable(error);
    }
    if (ended) {
      client.dropNewSession(jar);
      const response = appState?.silent
        ? signOutRequiredPage(client.signOutUrl, client.parentOrigins)
        : redirect(client.signOutUrl);
      return withCookies(response, jar);
    }

    returnTo = client.safeReturnTo(appState?.returnTo);
    silent = appState?.silent === true;
    if (!silent) client.loopGuard.arm(returnTo, jar);
  } catch (error) {
    // Only a package that signs in silently has a parent to ask.
    const { silentSignIn } = client.can;
    if (silentSignIn && started?.silent && isSilentRefusal(error)) {
      await client.dropSignIn(jar);
      // Signed in at the top level moments ago, and still refused: asking
      // again would loop, so let the User go round once more by hand.
      const topLevel = client.loopGuard.armedFor(jar);
      const response = topLevel
        ? signInButtonPage(client.safeReturnTo(topLevel))
        : signInRequiredPage(
            silentSignIn.client,
            client.safeReturnTo(started.returnTo),
            client.parentOrigins,
          );
      return withCookies(response, jar);
    }
    return signInFailed(error);
  }

  // Framed: go on from a page, not a redirect (`continuePage`).
  return withCookies(silent ? continuePage(returnTo) : redirect(returnTo), jar);
}

/**
 * `POST /auth/logout`, the Shell's and an Isolated App's only: records the
 * Session as ended, so every package treats it as signed out, clears this
 * package's cookie, and signs out at Auth0, which comes back to the Shell's
 * `/`, or to an Isolated App's own.
 */
async function logout(client: Client, request: Request) {
  const jar = newJar(request);
  const session = await client.currentSession(jar);
  if (session && !session.sid) {
    // A Session the record can't end: leaving for Auth0 would look like a
    // sign-out while recording nothing.
    return signOutFailed("The Session has no sid");
  }
  if (session?.sid) {
    try {
      // Before anything else: leaving for Auth0 without it would leave every
      // other package signed in.
      await client.record.end(session.sid);
    } catch (error) {
      return recordUnavailable(error);
    }
  }
  await client.clearSession(jar);
  return withCookies(redirect(client.signOutUrl), jar);
}

/**
 * Answers a request to `/auth/*`: `GET /auth/login`, `GET /auth/callback`,
 * `POST /auth/logout` where the package signs out, and Impersonation's
 * routes where it starts them (`handleImpersonation`). The sign-in
 * requirement lets all of them through, so each POST is refused here, with
 * a 403 that changes nothing, unless it comes from the package's own origin.
 * Without `client` (sign-in isn't configured) it refuses everything.
 */
export async function handleAuth(
  client: Client | undefined,
  request: Request,
): Promise<Response> {
  if (!client) return notConfiguredPage();

  const { pathname } = new URL(request.url);
  if (request.method === "GET" && pathname === "/auth/login") {
    return login(client, request);
  }
  if (request.method === "GET" && pathname === "/auth/callback") {
    return callback(client, request);
  }
  if (
    client.can.signsOut &&
    request.method === "POST" &&
    pathname === "/auth/logout"
  ) {
    if (!client.fromOwnOrigin(request)) return originRefused(request);
    return logout(client, request);
  }
  const impersonating = await handleImpersonation(client, request);
  if (impersonating) return impersonating;
  return new Response("Not found", { status: 404 });
}
