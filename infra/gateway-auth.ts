// The MCP gateway's Auth0 setup (ADRs 0101 and 0102): its API and client, the
// internal API that stands for the Apps' tool endpoints, the Action that puts
// the User's email in both APIs' tokens, and the approved External agents
// (`@poc/gateway/external-agents`), which alone may connect. Only on a stage
// with a gateway, the only one of ours on its tenant: a tenant holds one
// import of Claude. Other teams' systems share that tenant, so nothing here
// may take over what's theirs. One step is by hand, opening the database
// connection to third-party clients, since `infra/` doesn't own it
// (`docs/development/external-agents.md`, A stage's External agents).

import { emailClaim } from "@poc/auth/core/email-claim";
import { readScope } from "@poc/gateway/contract";
import { externalAgents } from "@poc/gateway/external-agents";

import { qaZoneName } from "./domain";
import { emailActionCode } from "./email-action";
import {
  connectionIdleSeconds,
  connectionSeconds,
  gatewayTokenSeconds,
} from "./lifetimes";

/**
 * The internal API's identifier, the audience of a swapped token. Only a
 * name: nothing is served there.
 */
const toolsAudience = `https://${qaZoneName}/tools`;

/**
 * The tenant's settings MCP needs: `resource`, which MCP clients send, read
 * as `audience`; and client documents advertised, so that Claude identifies
 * itself by its own. A client still can't register itself.
 */
export const gatewayTenantSettings = {
  resourceParameterProfile: "compatibility",
  clientIdMetadataDocumentSupported: true,
};

/**
 * Declares it all for the gateway at `url`, on a tenant with
 * {@link gatewayTenantSettings}.
 */
export function declareGatewayAuth({
  url,
  tenant,
  provider,
}: {
  url: string;
  tenant: auth0.Tenant;
  provider: auth0.Provider;
}) {
  const opts = { provider };

  /** An API with the one permission, which only a client granted it may use, for a User. */
  function declareApi(
    name: string,
    args: Pick<auth0.ResourceServerArgs, "name" | "identifier"> &
      Partial<auth0.ResourceServerArgs>,
  ) {
    const api = new auth0.ResourceServer(
      name,
      {
        signingAlg: "RS256",
        tokenLifetime: gatewayTokenSeconds,
        // Auth0 refuses one longer than `tokenLifetime`, and its default is.
        tokenLifetimeForWeb: gatewayTokenSeconds,
        subjectTypeAuthorization: {
          user: { policy: "require_client_grant" },
          client: { policy: "deny_all" },
        },
        ...args,
      },
      opts,
    );
    const scopes = new auth0.ResourceServerScopes(
      `${name}Scopes`,
      {
        resourceServerIdentifier: api.identifier,
        scopes: [{ name: readScope, description: "Read what you can see" }],
      },
      opts,
    );
    return { api, scopes };
  }

  /** Lets a client ask for an API's permission, for a User. */
  function grant(
    name: string,
    clientId: $util.Output<string>,
    { api, scopes }: ReturnType<typeof declareApi>,
  ) {
    new auth0.ClientGrant(
      name,
      {
        clientId,
        audience: api.identifier,
        scopes: [readScope],
        subjectType: "user",
      },
      { ...opts, dependsOn: [scopes] },
    );
  }

  const gatewayApi = declareApi("GatewayApi", {
    name: `poc-${$app.stage}-gateway`,
    identifier: url,
    // Lets a Connection renew itself.
    allowOfflineAccess: true,
  });
  const toolsApi = declareApi("ToolsApi", {
    name: `poc-${$app.stage}-tools`,
    identifier: toolsAudience,
    // The User consented to the gateway, and never sees this one.
    skipConsentForVerifiableFirstPartyClients: true,
  });

  // The gateway as a client: tied to its API, it may swap a token meant for
  // that API, and no other.
  const gateway = new auth0.Client(
    "GatewayClient",
    {
      name: `poc-${$app.stage}-gateway`,
      appType: "resource_server",
      oidcConformant: true,
      resourceServerIdentifier: gatewayApi.api.identifier,
      tokenExchange: {
        allowAnyProfileOfTypes: ["on_behalf_of_token_exchange"],
      },
    },
    opts,
  );
  // Reading the secret back needs `read:client_keys`.
  const credentials = new auth0.ClientCredentials(
    "GatewayCredentials",
    { clientId: gateway.clientId, authenticationMethod: "client_secret_post" },
    opts,
  );
  grant("GatewayToolsGrant", gateway.clientId, toolsApi);

  const approved = externalAgents.map(({ id, name, document, description }) => {
    const client = new auth0.ClientCimd(
      `${id}Client`,
      {
        externalClientId: document,
        description,
        refreshToken: {
          rotationType: "rotating",
          expirationType: "expiring",
          idleTokenLifetime: connectionIdleSeconds,
          infiniteIdleTokenLifetime: false,
          tokenLifetime: connectionSeconds,
          infiniteTokenLifetime: false,
          // Two of an agent's servers may renew at once, in seconds.
          leeway: 30,
        },
      },
      // Auth0 imports a client document only once the tenant allows them.
      { ...opts, dependsOn: [tenant] },
    );
    grant(`${id}GatewayGrant`, client.clientId, gatewayApi);
    return { clientId: client.clientId, name };
  });

  const action = new auth0.Action(
    "GatewayEmailAction",
    {
      name: `poc-${$app.stage}-gateway-email`,
      code: emailActionCode({
        claim: emailClaim,
        audiences: [url, toolsAudience],
      }),
      runtime: "node22",
      supportedTriggers: { id: "post-login", version: "v3" },
      deploy: true,
    },
    opts,
  );
  // Adds it after any others, rather than owning the whole trigger.
  new auth0.TriggerAction(
    "GatewayEmailTrigger",
    { trigger: "post-login", actionId: action.id },
    opts,
  );

  const tokens = { audience: toolsAudience, clientId: gateway.clientId };
  return {
    tokens,
    /** `GatewayAuth`: what the gateway swaps a token with, and its alone. */
    link: new sst.Linkable("GatewayAuth", {
      properties: {
        ...tokens,
        clientSecret: credentials.clientSecret.apply((secret) => secret!),
      },
    }),
    /** The approved External agents, by the client ids Auth0 gave them. */
    externalAgents: approved,
  };
}
