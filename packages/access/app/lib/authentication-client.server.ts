/**
 * Auth0's Authentication API, over plain `fetch`: the one call Access makes
 * to it, which needs no token, only a client enabled on the database
 * connection. Only on the server.
 */

import { databaseConnection, refusal } from "./management-client.server.ts";

/**
 * A client for the Authentication API at `domain`. Each method throws a
 * `ManagementError` for a refusal, as the Management API's calls do, so a
 * caller handles Auth0's refusals one way.
 */
export function authenticationClient({ domain }: { domain: string }) {
  const base = `https://${domain}`;

  return {
    /**
     * Asks Auth0 to send the User with `email`, in the default database
     * connection, its Change Password email
     * (`/dbconnections/change_password`), as "Forgot password" does.
     * `clientId` is a client enabled on that connection, such as Access's
     * sign-in client. Auth0 answers the same whether or not the email has a
     * User.
     */
    async sendPasswordEmail(email: string, clientId: string) {
      const response = await fetch(`${base}/dbconnections/change_password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: clientId,
          email,
          connection: databaseConnection,
        }),
      });
      if (!response.ok) throw await refusal(response);
    },
  };
}

export type AuthenticationClient = ReturnType<typeof authenticationClient>;
