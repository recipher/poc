/**
 * Auth0's Authentication API, over plain `fetch`: the one call Settings
 * makes to it, which needs no token, only a client enabled on the database
 * connection. Only on the server.
 */

import { databaseConnection } from "@poc/auth/core/connection";
import { Resource } from "sst";

/** Auth0 refused a request to its Authentication API. */
export class AuthenticationError extends Error {
  /** Auth0's HTTP status. */
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AuthenticationError";
    this.status = status;
  }
}

/** What Settings asks of Auth0's Authentication API. */
export interface Authentication {
  /**
   * Asks Auth0 to email `email` its link to set a new password: the
   * Change Password email "Forgot password" sends. No password passes
   * through Settings.
   */
  sendPasswordEmail(email: string): Promise<void>;
}

/**
 * A client for the Authentication API at `domain`, as `clientId`, a client
 * enabled on `@poc/auth`'s `databaseConnection` (Settings' sign-in client).
 * It throws an `AuthenticationError` for a refusal.
 */
export function authenticationClient({
  domain,
  clientId,
}: {
  domain: string;
  clientId: string;
}): Authentication {
  return {
    async sendPasswordEmail(email) {
      const response = await fetch(
        `https://${domain}/dbconnections/change_password`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            client_id: clientId,
            email,
            connection: databaseConnection,
          }),
        },
      );
      if (!response.ok) {
        throw new AuthenticationError(
          response.status,
          `Auth0 refused the Change Password email with ${response.status}`,
        );
      }
    },
  };
}

/**
 * Settings' Authentication API client: at the linked tenant's domain
 * (`Auth0`, the `qa` custom domain there, so the emailed link is on it), as
 * Settings' own sign-in client (`SettingsAuth`), which `infra/auth.ts`
 * enables on the database connection. Only reached once sign-in has passed,
 * so both links are there.
 */
export function settingsAuthentication(): Authentication {
  return authenticationClient({
    domain: Resource.Auth0.domain,
    clientId: Resource.SettingsAuth.clientId,
  });
}
