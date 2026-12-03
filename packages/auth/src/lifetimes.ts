// Repeated from `infra/lifetimes.ts`, which this package can't import: keep
// the two in step.

/** Each package's Session cookie, in seconds: absolute from issue, never sliding. */
export const sessionCookieSeconds = 60 * 60;
