// Holidays' own Auth0 client (ADR 0004), declared as the platform declares a
// Platform App's in its `infra/auth.ts`, which is the reference: change them
// together. Linked to the site as `HolidaysAuth`. The tenant's settings, its
// roles and the sign-out record are the platform's, not Holidays'.

import { databaseConnection } from "@poc/auth/core/connection";

/**
 * `HolidaysAuth`, Holidays' sign-in client on the stage's tenant, which
 * signs in at `url`. The `Auth0Domain`, `Auth0ClientId` and
 * `Auth0ClientSecret` secrets are the `poc-holidays-deploy`
 * machine-to-machine client's: `--stage qa` for `qa`, `--fallback` for every
 * personal stage.
 */
export function holidaysAuth(url: string) {
  // The tenant's canonical `*.auth0.com` domain: a Management API token got
  // through the custom domain only works through it.
  const provider = new auth0.Provider("Auth0Provider", {
    domain: new sst.Secret("Auth0Domain").value,
    clientId: new sst.Secret("Auth0ClientId").value,
    clientSecret: new sst.Secret("Auth0ClientSecret").value,
  });
  const opts = { provider };

  const client = new auth0.Client(
    "HolidaysAuthClient",
    {
      name: `poc-${$app.stage}-holidays`,
      appType: "regular_web",
      oidcConformant: true,
      grantTypes: ["authorization_code"],
      // Auth0's default, pinned so a dashboard switch to HS256 (signed with
      // the client secret) gets reverted on deploy.
      jwtConfiguration: { alg: "RS256" },
      callbacks: [`${url}/auth/callback`],
      webOrigins: [],
      // Off `qa`, Holidays signs out back to its own `/` when it runs in
      // Isolation (ADR 0006). On `qa` only the Shell signs out.
      allowedLogoutUrls: $app.stage === "qa" ? [] : [`${url}/`],
      // Auth0 requires https here, which only `qa` has.
      initiateLoginUri: $app.stage === "qa" ? `${url}/auth/login` : undefined,
    },
    opts,
  );

  // Reading the secret back needs `read:client_keys`.
  const credentials = new auth0.ClientCredentials(
    "HolidaysAuthCredentials",
    { clientId: client.clientId, authenticationMethod: "client_secret_post" },
    opts,
  );

  // The database connection the platform's Users sign in with, which neither
  // the platform nor Holidays owns. Enabled for this client alone: the
  // authoritative `auth0.ConnectionClients` would disable every other client
  // on it.
  const connection = auth0.getConnectionOutput(
    { name: databaseConnection, skipEnabledClients: true },
    opts,
  );
  new auth0.ConnectionClient(
    "HolidaysAuthConnection",
    { connectionId: connection.id, clientId: client.clientId },
    opts,
  );

  const cookieSecret = new random.RandomPassword("HolidaysAuthCookie", {
    length: 64,
    special: false,
  });

  return new sst.Linkable("HolidaysAuth", {
    properties: {
      clientId: client.clientId,
      clientSecret: credentials.clientSecret.apply((secret) => secret!),
      cookieSecret: cookieSecret.result,
    },
  });
}
