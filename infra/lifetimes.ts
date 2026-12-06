// How long sign-in lasts, in one place (ADRs 0004 and 0005). `infra/auth.ts`
// applies the tenant's settings; `@poc/auth` must use the same Session cookie
// lifetime and sign-out record TTL.

const hour = 60 * 60;
const day = 24 * hour;

/** Auth0's absolute session lifetime, in hours, as `auth0.Tenant` takes it. */
export const auth0SessionLifetimeHours = (7 * day) / hour;

/** Auth0's idle timeout, in hours, as `auth0.Tenant` takes it. */
export const auth0IdleTimeoutHours = (3 * day) / hour;

/** Each package's Session cookie, in seconds: absolute from issue, never sliding. */
export const sessionCookieSeconds = hour;

/** How long a sign-out record lives after it's written, in seconds (its TTL). */
export const signOutRecordTtlSeconds = 7 * day;

/**
 * How long an Impersonation record lives after it starts, in seconds (its
 * TTL): Auth0's absolute session lifetime.
 */
export const impersonationRecordTtlSeconds = auth0SessionLifetimeHours * hour;
