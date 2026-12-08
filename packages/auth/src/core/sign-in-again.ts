import { signInUrl } from "@poc/frame/message";

/**
 * This package's own sign-in, coming back to `returnTo`, that has Auth0 ask
 * for the password again however recent its Session (`/auth/login`'s
 * `reauthenticate=1`): before a change to the User's own sign-in, such as
 * their email (ADR 0031). Auth0's page can't be framed, so a framed App
 * sends the top window there.
 */
export function signInAgainUrl(returnTo: string): string {
  return `${signInUrl("", returnTo)}&reauthenticate=1`;
}
