/**
 * The Auth0 database connection every package's client is enabled on, where
 * Users sign in and Access creates Owners' Users (ADR 0017). It must exist,
 * by this name, on the `qa` tenant and on the shared dev tenant: `infra/`
 * looks it up but doesn't own it.
 */
export const databaseConnection = "Global";
