// Repeated from `infra/lifetimes.ts`, which this package can't import;
// `infra/lifetimes.test.ts` checks the two agree.

/** Each package's Session cookie, in seconds: absolute from issue, never sliding. */
export const sessionCookieSeconds = 60 * 60;

/** How long a sign-out record lives after it's written, in seconds (its TTL). */
export const signOutRecordTtlSeconds = 7 * 24 * 60 * 60;

/**
 * How long an Impersonation record lives after it starts, in seconds (its
 * TTL): Auth0's absolute session lifetime, which no Session outlives.
 */
export const impersonationRecordTtlSeconds = 7 * 24 * 60 * 60;

/**
 * How long after a top-level sign-in a refused silent sign-in counts as a
 * loop, and shows a Sign in button instead of asking the parent again.
 */
export const loopGuardSeconds = 60;
