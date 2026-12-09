// The `@openfga/sdk` client the asker asks through, built from the `Fga`
// link (ADR 0039).

import { CredentialsMethod, OpenFgaClient } from "@openfga/sdk";

import type { CheckClient } from "./asker.ts";

/**
 * The `Fga` link's properties: where the store is, the model the server was
 * built with, and the reader's credentials. The local OpenFGA has no
 * credentials, so under `sst dev` there are none.
 */
export interface FgaLink {
  apiUrl: string;
  storeId: string;
  modelId: string;
  /** Auth0 FGA's client credentials, on `qa` and production. */
  credentials?: {
    /** The token issuer, e.g. `auth.fga.dev`. */
    issuer: string;
    clientId: string;
    clientSecret: string;
  };
}

/**
 * OpenFGA's SDK client for `link`, pinned to its store and model. It
 * doesn't retry on its own: the asker owns the timeout and the retry.
 */
export function fgaClient(link: FgaLink): CheckClient {
  const { apiUrl, storeId, modelId, credentials } = link;
  return new OpenFgaClient({
    apiUrl,
    storeId,
    authorizationModelId: modelId,
    retryParams: { maxRetry: 0 },
    credentials: clientCredentials(apiUrl, credentials),
  });
}

/**
 * The SDK's client-credentials configuration for Auth0 FGA at `apiUrl`, or
 * undefined for the local OpenFGA, which has none.
 */
export function clientCredentials(
  apiUrl: string,
  credentials: FgaLink["credentials"],
) {
  return (
    credentials && {
      method: CredentialsMethod.ClientCredentials as const,
      config: {
        apiTokenIssuer: credentials.issuer,
        apiAudience: `${apiUrl.replace(/\/$/, "")}/`,
        clientId: credentials.clientId,
        clientSecret: credentials.clientSecret,
      },
    }
  );
}
