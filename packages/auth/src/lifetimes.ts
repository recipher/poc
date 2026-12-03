// Repeated from `infra/lifetimes.ts`, which this package can't import: keep
// the two in step.

/** Each package's Session cookie, in seconds: absolute from issue, never sliding. */
export const sessionCookieSeconds = 60 * 60;

/**
 * How long after a top-level sign-in a refused silent sign-in counts as a
 * loop, and shows a Sign in button instead of asking the parent again.
 */
export const loopGuardSeconds = 60;
