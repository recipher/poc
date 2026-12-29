import { databaseConnection } from "@poc/auth/core/connection";
import { Resource } from "sst";

export class AuthenticationError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AuthenticationError";
    this.status = status;
  }
}

export interface Authentication {
  sendPasswordEmail(email: string): Promise<void>;
}

/** Calls Auth0's Authentication API (no token needed; client must be enabled on the DB connection). */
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

/** Uses the tenant's custom domain (`Auth0`) so the emailed link stays on it. */
export function settingsAuthentication(): Authentication {
  return authenticationClient({
    domain: Resource.Auth0.domain,
    clientId: Resource.SettingsAuth.clientId,
  });
}
