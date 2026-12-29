import {
  reportRequest,
  type SignInRequired,
  signInPath,
  signInRequired,
  signInUrl,
  signInUrlPrefix,
  signOutRequired,
} from "@poc/frame/message";

/** The responses `@poc/auth` answers with itself: pages and redirects. */

const noStore = { "Cache-Control": "no-store" };
const html = { "Content-Type": "text/html; charset=utf-8", ...noStore };

/** A redirect no cache keeps: a 303 after a form's POST. */
export function redirect(location: string, status: 302 | 303 = 302) {
  return new Response(null, {
    status,
    headers: { Location: location, ...noStore },
  });
}

function messagePage(title: string, body: string, status: number) {
  return new Response(
    `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body><h1>${title}</h1><p>${body}</p></body>
</html>`,
    { status, headers: html },
  );
}

/**
 * The sign-out record or the Impersonation record couldn't be read or
 * written: fail closed.
 */
export function recordUnavailable(error: unknown) {
  console.error("A sign-in record is unavailable", error);
  return messagePage(
    "Sign-in is unavailable",
    "We couldn't check your sign-in just now. Try again in a moment.",
    503,
  );
}

/**
 * A request that could act for a signed-in User, and didn't come from this
 * package's own origin (`fromOrigin`). Logged, since every write being
 * refused means the package's own URL is set wrong; without the `Origin`,
 * which the sender chooses.
 */
export function originRefused(request: Request) {
  console.warn(
    `Refused a ${request.method}: its Origin isn't this package's own`,
  );
  return messagePage(
    "Couldn’t do that",
    "The request didn’t come from this site’s own pages. Reload the page and try again.",
    403,
  );
}

/** An Impersonation route refusing a request, saying why. */
export function impersonationRefused(status: number, reason: string) {
  return messagePage("Couldn’t sign in as someone else", reason, status);
}

/** `error`'s name, all that's logged of an error that may hold an email. */
export function errorName(error: unknown): string {
  return error instanceof Error ? error.name : typeof error;
}

/**
 * FGA couldn't say whether the Session's own User is an Administrator, so
 * no Impersonation starts: never taken as a "no". Logs only the error's
 * name: an SDK's error may hold the request, and so the email.
 */
export function administratorUnknown(error: unknown) {
  console.error(
    `Couldn't ask whether the User is an Administrator: ${errorName(error)}`,
  );
  return messagePage(
    "Couldn’t sign in as someone else",
    "We couldn’t check you’re an Administrator just now. Try again in a moment.",
    503,
  );
}

/** The dev tenant's Users couldn't be looked up. */
export function lookupUnavailable(error: unknown) {
  console.error("The User lookup is unavailable", error);
  return messagePage(
    "Couldn't look Users up",
    "We couldn't reach the dev tenant just now. Try again in a moment.",
    502,
  );
}

export function notConfiguredPage() {
  return messagePage(
    "Sign-in isn't configured",
    "Sign-in isn't configured on this stage, so nothing here can be shown.",
    500,
  );
}

export function signInFailed(error: unknown) {
  console.error("Sign-in failed", error);
  return messagePage(
    "Couldn't sign in",
    "We couldn't sign you in. Try again from the page you were on.",
    500,
  );
}

export function signOutFailed(reason: string) {
  console.error("Sign-out failed", reason);
  return messagePage(
    "Couldn't sign out",
    "We couldn't sign you out. Try again from the page you were on.",
    500,
  );
}

function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** A script's source, safe inside a `<script>` element. */
function scriptSource(script: string) {
  return script.replaceAll("<", "\\u003c");
}

/**
 * Sends a top-level page load to sign in. A page rather than a redirect,
 * because the server never sees the URL's fragment: the browser adds it, so
 * sign-in comes back to the whole URL. Without script, it falls back to the
 * URL the server saw.
 */
export function signInPage(url: string) {
  const script = `location.replace(${JSON.stringify(signInUrlPrefix)} + encodeURIComponent(${JSON.stringify(url)} + location.hash))`;
  return new Response(
    `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Signing in…</title>
<script>${scriptSource(script)}</script>
<noscript><meta http-equiv="refresh" content="0;url=${escapeHtml(signInUrl("", url))}"></noscript>
</head>
</html>`,
    { headers: html },
  );
}

/**
 * A framed callback's answer to a refused silent sign-in: asks the parent (the
 * Shell, or a Bridge) to sign in at the top level instead (ADR 0004). At the
 * top level, where nobody could, it signs in there itself.
 */
export function signInRequiredPage(
  client: SignInRequired["client"],
  returnTo: string,
  parentOrigins: string[],
) {
  return askParentPage(
    "Signing in…",
    signInRequired(client, returnTo),
    signInUrl("", returnTo),
    parentOrigins,
  );
}

/**
 * A framed callback's answer to a silent sign-in to an ended Session (an
 * abandoned sign-out): sets no cookie, and asks the parent (the Shell, or a
 * Bridge) to finish the sign-out at Auth0 (ADR 0005), since a frame can't
 * send the top window anywhere. At the top level it goes there itself.
 */
export function signOutRequiredPage(
  signOutUrl: string,
  parentOrigins: string[],
) {
  return askParentPage(
    "Signing out…",
    signOutRequired,
    signOutUrl,
    parentOrigins,
  );
}

/**
 * A page that posts `message` to its parent. It posts to each origin that
 * may frame it; only the parent's gets it. It asks again when the parent says
 * it has started listening, as an App's Location report does, in case the
 * parent wasn't listening yet. At the top level, where there's no parent, it
 * goes to `topLevel` instead.
 */
function askParentPage(
  title: string,
  message: object,
  topLevel: string,
  parentOrigins: string[],
) {
  const script = `(function (message, origins, topLevel, listening) {
  if (window.parent === window) return window.location.replace(topLevel);
  function ask() {
    for (const origin of origins) window.parent.postMessage(message, origin);
  }
  window.addEventListener("message", function (event) {
    if (event.source !== window.parent || !origins.includes(event.origin)) return;
    if (event.data && event.data.type === listening) ask();
  });
  ask();
})(${[message, parentOrigins, topLevel, reportRequest.type].map((arg) => JSON.stringify(arg)).join(", ")});`;
  return new Response(
    `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>${title}</title></head>
<body><script>${scriptSource(script)}</script></body>
</html>`,
    { headers: html },
  );
}

/**
 * A framed silent sign-in's way on to `returnTo`, in place of a redirect.
 * The callback is still in the redirect chain from Auth0, which in dev is
 * cross-site, and Firefox withholds `SameSite=Lax` cookies from the rest of
 * that chain, so a redirect would reach the page without the Session cookie
 * the callback just set, and sign in silently again, for ever. Navigating
 * from this page starts a same-site chain of its own. It keeps the fragment
 * the browser carried to the callback, as a redirect would have, unless
 * `returnTo` has one of its own.
 */
export function continuePage(returnTo: string) {
  const script = `(function (to) {
  window.location.replace(to.indexOf("#") === -1 ? to + window.location.hash : to);
})(${JSON.stringify(returnTo)});`;
  return new Response(
    `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Signing in…</title></head>
<body><script>${scriptSource(script)}</script></body>
</html>`,
    { headers: html },
  );
}

/**
 * The loop guard's answer to a refused silent sign-in: a button that runs
 * the same top-level sign-in again, coming back to the same place.
 */
export function signInButtonPage(returnTo: string) {
  return new Response(
    `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Sign in</title></head>
<body>
<p>This page couldn't sign you in on its own.</p>
<form method="get" action="${signInPath}" target="_top">
<input type="hidden" name="returnTo" value="${escapeHtml(returnTo)}">
<button type="submit">Sign in</button>
</form>
</body>
</html>`,
    { headers: html },
  );
}
