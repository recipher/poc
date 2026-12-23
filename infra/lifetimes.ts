// How long sign-in lasts, in one place (ADRs 0004 and 0005). `infra/auth.ts`
// applies the tenant's settings; `@poc/auth` must use the same Session cookie
// lifetime and sign-out record TTL.

import { stopsWithinMinutes } from "@poc/gateway/contract";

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

/**
 * An access token for the gateway, or one swapped from it for the Apps' tool
 * endpoints, in seconds: how long an ended Connection may still answer (ADR
 * 0102).
 */
export const gatewayTokenSeconds = stopsWithinMinutes * 60;

/** How long a Connection lasts unused, in seconds (ADR 0102). */
export const connectionIdleSeconds = 30 * day;

/** How long a Connection lasts at most, in seconds (ADR 0102). */
export const connectionSeconds = 90 * day;
