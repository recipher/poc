// Sign-in with Auth0 (ADRs 0004 and 0005): each package's Auth0 client, the
// tenant's settings, the `qa` custom domain and Change Password email, the
// sign-out record, Impersonation's record and lookup client (ADR 0015, off
// `qa`), Access's and Settings' Management API clients, the credential's
// signing key pair (ADR 0091), Home's own (ADR 0107), the MCP gateway's own
// setup (`gateway-auth.ts`) and its signing key (ADR 0101), on `qa` only, and the
// links that hand them to the packages. Only stages
// with a Shell URL (`qa` and `sst dev`) get any of it; deployed stages without
// a domain get nothing, and their packages refuse every page.

import { databaseConnection } from "@poc/auth/core/connection";
import { readActions, type RecordName, writeActions } from "@poc/auth/infra";
import { connectionScopes } from "@poc/gateway/connections";

import {
  gatewayUrl,
  hostname,
  type Package,
  hostUrl,
  qaZone,
  shellUrl,
} from "./domain";
import { declareGatewayAuth, gatewayTenantSettings } from "./gateway-auth";
import { auth0IdleTimeoutHours, auth0SessionLifetimeHours } from "./lifetimes";
import { titleCase } from "./names";

const packages: Package[] = [
  "shell",
  "home",
  "worker",
  "account",
  "access",
  "service",
  "inbox",
  "settings",
];

/**
 * The link names: `ShellAuth`, `HomeAuth`, `WorkerAuth`, `AccountAuth`,
 * `AccessAuth`, `ServiceAuth`, `InboxAuth`, `SettingsAuth`.
 */
function linkName(name: Package) {
  return `${titleCase(name)}Auth`;
}

/**
 * Whether a package's client may sign out, back to its own `/`: the Shell's
 * always (ADR 0005), and off `qa` each App's too, for when it runs in
 * Isolation (ADR 0006).
 */
function signsOut(name: Package) {
  return name === "shell" || $app.stage !== "qa";
}

function declare() {
  // The deploying machine-to-machine client, set per tenant: `--stage qa` for
  // `qa`, `--fallback` for every personal `sst dev` stage. The domain is the
  // tenant's canonical `*.auth0.com` one: a Management API token got through
  // the custom domain only works through it.
  const tenantDomain = new sst.Secret("Auth0Domain");
  const provider = new auth0.Provider("Auth0Provider", {
    domain: tenantDomain.value,
    clientId: new sst.Secret("Auth0ClientId").value,
    clientSecret: new sst.Secret("Auth0ClientSecret").value,
  });
  const opts = { provider };

  const gateway = gatewayUrl();
  const tenant = new auth0.Tenant(
    "Auth0Tenant",
    {
      sessionLifetime: auth0SessionLifetimeHours,
      idleSessionLifetime: auth0IdleTimeoutHours,
      ...(gateway && gatewayTenantSettings),
    },
    opts,
  );

  // The database connection, `@poc/auth`'s `databaseConnection`. `infra/`
  // doesn't own it, so each
  // client is enabled on it one by one: the authoritative
  // `auth0.ConnectionClients` would disable every other client on it, such as
  // other developers' stages sharing the dev tenant.
  const connection = auth0.getConnectionOutput(
    { name: databaseConnection, skipEnabledClients: true },
    opts,
  );

  const clients = Object.fromEntries(
    packages.map((name) => {
      // Every package with Auth0 has a URL, since the Shell does.
      const url = hostUrl(name)!;
      const resource = linkName(name);

      const client = new auth0.Client(
        `${resource}Client`,
        {
          name: `poc-${$app.stage}-${name}`,
          appType: "regular_web",
          oidcConformant: true,
          grantTypes: ["authorization_code"],
          // Auth0's default, pinned so a dashboard switch to HS256 (signed
          // with the client secret) gets reverted on deploy.
          jwtConfiguration: { alg: "RS256" },
          callbacks: [`${url}/auth/callback`],
          webOrigins: [],
          allowedLogoutUrls: signsOut(name) ? [`${url}/`] : [],
          // Auth0 requires https here, which only `qa` has.
          initiateLoginUri:
            $app.stage === "qa" ? `${url}/auth/login` : undefined,
        },
        opts,
      );

      // Reading the secret back needs `read:client_keys`.
      const credentials = new auth0.ClientCredentials(
        `${resource}Credentials`,
        {
          clientId: client.clientId,
          authenticationMethod: "client_secret_post",
        },
        opts,
      );

      new auth0.ConnectionClient(
        `${resource}Connection`,
        { connectionId: connection.id, clientId: client.clientId },
        opts,
      );

      const cookieSecret = new random.RandomPassword(`${resource}Cookie`, {
        length: 64,
        special: false,
      });

      const link = new sst.Linkable(resource, {
        properties: {
          clientId: client.clientId,
          clientSecret: credentials.clientSecret.apply((secret) => secret!),
          cookieSecret: cookieSecret.result,
        },
      });

      return [name, { client, link }];
    }),
  ) as Record<Package, { client: auth0.Client; link: sst.Linkable<object> }>;

  const host = hostname("auth");
  const domain = host ? customDomain(host, opts) : tenantDomain.value;

  const auth0Link = new sst.Linkable("Auth0", {
    properties: { domain, shellClientId: clients.shell.client.clientId },
  });

  const signOutRecord = recordLinks("SignOutRecord", "SignOutTable");

  const accessManagement = declareAccessManagement(tenantDomain, opts, {
    connections: gateway !== undefined,
  });
  const settingsManagement = declareSettingsManagement(tenantDomain, opts, {
    connections: gateway !== undefined,
  });
  const serviceManagement = declareServiceManagement(tenantDomain, opts);

  const impersonation = sharesDevTenant()
    ? declareImpersonation(tenantDomain, opts)
    : undefined;

  const credential = declareCredential();

  const gatewayAuth = gateway
    ? declareGatewayAuth({ url: gateway, tenant, provider })
    : undefined;
  const gatewayCredential =
    gatewayAuth && declareGatewayCredential(gatewayAuth.tokens);

  const connections =
    gateway && gatewayAuth
      ? new sst.Linkable("Connections", {
          properties: { gateway, externalAgents: gatewayAuth.externalAgents },
        })
      : undefined;

  return {
    connections,
    credential,
    gatewayAuth,
    gatewayCredential,
    homeCredential: declareHomeCredential(clients.home.client),
    auth0Link,
    clients,
    signOutRecord,
    accessManagement,
    settingsManagement,
    serviceManagement,
    impersonation,
  };
}

/**
 * A record's table, keyed by `sid` with entries expiring at `expiresAt`, and
 * its links, in place of the table's own, which would grant every package
 * `dynamodb:*`. `reader`, under the record's name, has the table's
 * `name` and grants what every package may do; `writer` grants the rest of
 * what the Shell may do, and has no properties. `@poc/auth/infra` says which
 * actions are which. The table is named apart from its record because SST's
 * linkable names must be unique.
 */
function recordLinks(name: RecordName, tableName: string) {
  const table = new sst.aws.Dynamo(tableName, {
    fields: { sid: "string" },
    primaryIndex: { hashKey: "sid" },
    ttl: "expiresAt",
  });
  const grant = (actions: string[]) => [
    sst.aws.permission({ actions, resources: [table.arn] }),
  ];
  return {
    name,
    reader: new sst.Linkable(name, {
      properties: { name: table.name },
      include: grant(readActions),
    }),
    writer: new sst.Linkable(`${name}Writer`, {
      properties: {},
      include: grant(writeActions("shell", name)),
    }),
  };
}

/**
 * The credential's signing key pair (ADR 0091), ECDSA on P-256, made by the
 * deploy and kept in its state. `signer`, `CredentialSigner`, has the
 * private half and is the Shell's alone: with it the Shell signs the
 * assertion that addresses a call to one App. `link`, `Credential`, has
 * the public halves, a JSON list of SPKI PEMs, for every App to check one
 * by: Platform Apps link it, and External Apps rebuild it from the one
 * parameter `infra/platform.ts` publishes.
 *
 * To rotate the key: declare the next `tls.PrivateKey` and add its public
 * half to the list, deploy the platform and then each External App, and
 * only then sign with it and drop the old one from the list.
 */
function declareCredential() {
  const key = new tls.PrivateKey("CredentialKey", {
    algorithm: "ECDSA",
    ecdsaCurve: "P256",
  });
  return {
    signer: new sst.Linkable("CredentialSigner", {
      properties: { privateKey: key.privateKeyPemPkcs8 },
    }),
    link: new sst.Linkable("Credential", {
      properties: { publicKeys: $jsonStringify([key.publicKeyPem]) },
    }),
  };
}

/**
 * Home's credential (ADR 0107): a signing key pair of its own, made and
 * rotated as `declareCredential`'s is, so that neither Home nor the Shell
 * can sign as the other. `signer`, `HomeCredentialSigner`, has the private
 * half and is Home's alone. `properties` are the public halves and Home's
 * Auth0 client id, which `infra/platform.ts` publishes for External Apps to
 * rebuild as `HomeCredential`: only they answer Home, so no Platform App
 * links it.
 */
function declareHomeCredential(client: auth0.Client) {
  const key = new tls.PrivateKey("HomeCredentialKey", {
    algorithm: "ECDSA",
    ecdsaCurve: "P256",
  });
  return {
    signer: new sst.Linkable("HomeCredentialSigner", {
      properties: { privateKey: key.privateKeyPemPkcs8 },
    }),
    properties: {
      publicKeys: $jsonStringify([key.publicKeyPem]),
      clientId: client.clientId,
    },
  };
}

/** What names a token Auth0 swapped for the gateway (ADR 0101). */
type GatewayTokens = {
  /** The identifier of the API that stands for the Apps' tool endpoints. */
  audience: $util.Input<string>;
  /** The gateway's own client's id. */
  clientId: $util.Input<string>;
};

/**
 * The gateway's credential (ADR 0101), on a stage with the gateway: a
 * signing key pair of its own, made and rotated as `declareCredential`'s is,
 * so that neither the Shell nor the gateway can sign as the other. `signer`,
 * `GatewayCredentialSigner`, has the private half and is the gateway's
 * alone. `link`, `GatewayCredential`, has the public halves and the
 * `tokens` an App holds the credential's token to: Platform Apps link it,
 * and External Apps rebuild it from the parameters `infra/platform.ts`
 * publishes.
 */
function declareGatewayCredential(tokens: GatewayTokens) {
  const key = new tls.PrivateKey("GatewayCredentialKey", {
    algorithm: "ECDSA",
    ecdsaCurve: "P256",
  });
  return {
    signer: new sst.Linkable("GatewayCredentialSigner", {
      properties: { privateKey: key.privateKeyPemPkcs8 },
    }),
    link: new sst.Linkable("GatewayCredential", {
      properties: {
        publicKeys: $jsonStringify([key.publicKeyPem]),
        audience: tokens.audience,
        clientId: tokens.clientId,
      },
    }),
  };
}

/**
 * Impersonation's infrastructure (ADR 0015), off `qa` only: the record of
 * running Impersonations, keyed by the Session's `sid` and expiring after
 * Auth0's absolute session lifetime (`impersonationRecordTtlSeconds`), and
 * a read-only machine-to-machine client for Auth0's Management API, to look
 * up the Users that may be impersonated. The client is separate from
 * Access's, whose link stays Access's alone, and has only `read:users`. Its
 * link, `ImpersonationLookup`, has the tenant's canonical
 * domain, as `AccessManagement`'s does.
 */
function declareImpersonation(
  tenantDomain: sst.Secret,
  opts: { provider: auth0.Provider },
) {
  const record = recordLinks("ImpersonationRecord", "ImpersonationTable");

  const client = new auth0.Client(
    "ImpersonationLookupClient",
    {
      name: `poc-${$app.stage}-impersonation-lookup`,
      appType: "non_interactive",
      grantTypes: ["client_credentials"],
      jwtConfiguration: { alg: "RS256" },
    },
    opts,
  );

  // Reading the secret back needs `read:client_keys`.
  const credentials = new auth0.ClientCredentials(
    "ImpersonationLookupCredentials",
    { clientId: client.clientId, authenticationMethod: "client_secret_post" },
    opts,
  );

  new auth0.ClientGrant(
    "ImpersonationLookupGrant",
    {
      clientId: client.clientId,
      audience: tenantDomain.value.apply(
        (domain) => `https://${domain}/api/v2/`,
      ),
      scopes: ["read:users"],
    },
    opts,
  );

  const lookup = new sst.Linkable("ImpersonationLookup", {
    properties: {
      domain: tenantDomain.value,
      clientId: client.clientId,
      clientSecret: credentials.clientSecret.apply((secret) => secret!),
    },
  });

  return { record, lookup };
}

/**
 * Access's own machine-to-machine client for Auth0's Management API (ADR
 * 0008), separate from its sign-in client, which stays an ordinary web client
 * with no grant. Granted only what Access does with Users: read (and look up
 * by email), invite (create and a password-change ticket), block, read a
 * User's Sign-ins from the logs, and create Owners' Users, marking a `qa` Owner until their email is sent (ADR 0017),
 * and with `connections`, where there's a gateway, list and end a Blocked
 * User's Connections (ADR 0102). Its link, `AccessManagement`, goes to Access and
 * `AccessSubscriber` alone, with the tenant's canonical domain, since a Management API
 * token is for the domain it was got through. It isn't enabled on the
 * database connection: it has no Users of its own.
 *
 * On a personal stage this manages the dev tenant's Users, which every
 * developer shares.
 */
function declareAccessManagement(
  tenantDomain: sst.Secret,
  opts: { provider: auth0.Provider },
  { connections }: { connections: boolean },
) {
  const client = new auth0.Client(
    "AccessManagementClient",
    {
      name: `poc-${$app.stage}-access-management`,
      appType: "non_interactive",
      grantTypes: ["client_credentials"],
      jwtConfiguration: { alg: "RS256" },
    },
    opts,
  );

  // Reading the secret back needs `read:client_keys`.
  const credentials = new auth0.ClientCredentials(
    "AccessManagementCredentials",
    { clientId: client.clientId, authenticationMethod: "client_secret_post" },
    opts,
  );

  new auth0.ClientGrant(
    "AccessManagementGrant",
    {
      clientId: client.clientId,
      audience: tenantDomain.value.apply(
        (domain) => `https://${domain}/api/v2/`,
      ),
      scopes: [
        "read:users",
        "create:users",
        "update:users",
        "create:user_tickets",
        // A User's Sign-ins, through the log search.
        "read:logs",
        ...(connections ? connectionScopes : []),
      ],
    },
    opts,
  );

  return new sst.Linkable("AccessManagement", {
    properties: {
      domain: tenantDomain.value,
      clientId: client.clientId,
      clientSecret: credentials.clientSecret.apply((secret) => secret!),
    },
  });
}

/**
 * Settings' own machine-to-machine client for Auth0's Management API, on the
 * model of Access's: separate from its sign-in client, and granted only
 * what Settings does with the signed-in User, read them (and look them up
 * by email), change their name or email, and with `connections`, where
 * there's a gateway, list and end their Connections (ADR 0102). Its link, `SettingsManagement`,
 * goes to Settings alone, with the tenant's canonical domain, since a
 * Management API token is for the domain it was got through. It isn't
 * enabled on the database connection: it has no Users of its own.
 *
 * On a personal stage this changes the dev tenant's Users, which every
 * developer shares.
 */
function declareSettingsManagement(
  tenantDomain: sst.Secret,
  opts: { provider: auth0.Provider },
  { connections }: { connections: boolean },
) {
  const client = new auth0.Client(
    "SettingsManagementClient",
    {
      name: `poc-${$app.stage}-settings-management`,
      appType: "non_interactive",
      grantTypes: ["client_credentials"],
      jwtConfiguration: { alg: "RS256" },
    },
    opts,
  );

  // Reading the secret back needs `read:client_keys`.
  const credentials = new auth0.ClientCredentials(
    "SettingsManagementCredentials",
    { clientId: client.clientId, authenticationMethod: "client_secret_post" },
    opts,
  );

  new auth0.ClientGrant(
    "SettingsManagementGrant",
    {
      clientId: client.clientId,
      audience: tenantDomain.value.apply(
        (domain) => `https://${domain}/api/v2/`,
      ),
      scopes: [
        "read:users",
        "update:users",
        ...(connections ? connectionScopes : []),
      ],
    },
    opts,
  );

  return new sst.Linkable("SettingsManagement", {
    properties: {
      domain: tenantDomain.value,
      clientId: client.clientId,
      clientSecret: credentials.clientSecret.apply((secret) => secret!),
    },
  });
}

/**
 * Service's own machine-to-machine client for Auth0's Management API, on the
 * model of Settings': granted only `read:users`, to name the Users on a Trail
 * by looking each `sub` up by id and to search for them, copying nothing
 * about them into Service (ADR 0037). Its link, `ServiceManagement`, goes to
 * Service alone, with the tenant's canonical domain. It isn't enabled on
 * the database connection: it has no Users of its own.
 */
function declareServiceManagement(
  tenantDomain: sst.Secret,
  opts: { provider: auth0.Provider },
) {
  const client = new auth0.Client(
    "ServiceManagementClient",
    {
      name: `poc-${$app.stage}-service-management`,
      appType: "non_interactive",
      grantTypes: ["client_credentials"],
      jwtConfiguration: { alg: "RS256" },
    },
    opts,
  );

  // Reading the secret back needs `read:client_keys`.
  const credentials = new auth0.ClientCredentials(
    "ServiceManagementCredentials",
    { clientId: client.clientId, authenticationMethod: "client_secret_post" },
    opts,
  );

  new auth0.ClientGrant(
    "ServiceManagementGrant",
    {
      clientId: client.clientId,
      audience: tenantDomain.value.apply(
        (domain) => `https://${domain}/api/v2/`,
      ),
      scopes: ["read:users"],
    },
    opts,
  );

  return new sst.Linkable("ServiceManagement", {
    properties: {
      domain: tenantDomain.value,
      clientId: client.clientId,
      clientSecret: credentials.clientSecret.apply((secret) => secret!),
    },
  });
}

/**
 * The `qa` custom domain, `auth.poc.qa.testglobal.net`, with Auth0-managed
 * certificates, verified through a record in the `qa` zone. It makes Auth0's
 * cookie same-site with every package, so silent sign-in works in a frame.
 * Resolves to the domain once it's verified.
 */
function customDomain(host: string, opts: { provider: auth0.Provider }) {
  const domain = new auth0.CustomDomain(
    "Auth0CustomDomain",
    { domain: host, type: "auth0_managed_certs" },
    opts,
  );

  const method = domain.verifications.apply(
    (verifications) =>
      verifications[0].methods[0] as { domain: string; record: string },
  );

  const record = new aws.route53.Record("Auth0CustomDomainRecord", {
    zoneId: qaZone(),
    // Fully qualified, as Route 53 takes it.
    name: method.domain,
    type: "CNAME",
    ttl: 300,
    records: [method.record],
  });

  const verification = new auth0.CustomDomainVerification(
    "Auth0CustomDomainVerification",
    { customDomainId: domain.id },
    { ...opts, dependsOn: [record], customTimeouts: { create: "15m" } },
  );

  return $resolve([verification.id, domain.domain]).apply(([, name]) => name);
}

/**
 * Whether a stage with Auth0 signs in with the shared dev tenant: every one
 * but `qa`, which has its own. Impersonation (ADR 0015) and the dev tenant's
 * Owners (ADR 0017) follow it.
 */
export function sharesDevTenant() {
  return $app.stage !== "qa";
}

const declared = shellUrl() ? declare() : undefined;

/**
 * What a package links for sign-in: `Auth0`, its own `<Package>Auth` and
 * `SignOutRecord`, and Impersonation's `ImpersonationRecord` and
 * `ImpersonationLookup` (ADR 0015), which every package gets but `qa` lacks.
 * The records grant only what `recordActions` allows: the Shell gets their
 * writers too, `SignOutRecordWriter` and `ImpersonationRecordWriter`, and
 * Settings `SignOutRecordWriter`, to end the Session of a User who confirms
 * an Email change (ADR 0031). For the credential (ADR 0091), the Shell
 * alone gets `CredentialSigner`, its private key, and every App
 * `Credential`, the public keys, and on a stage with the MCP gateway
 * `GatewayCredential` (ADR 0101). Home alone gets `HomeCredentialSigner`,
 * the key it signs its own with (ADR 0107). Nothing on deployed stages
 * without a domain.
 */
export function authLinks(name: Package) {
  if (!declared) return [];
  const {
    signOutRecord,
    impersonation,
    credential,
    gatewayCredential,
    homeCredential,
  } = declared;
  const records = impersonation
    ? [signOutRecord, impersonation.record]
    : [signOutRecord];
  return [
    declared.auth0Link,
    declared.clients[name].link,
    ...records.flatMap((record) =>
      writeActions(name, record.name).length > 0
        ? [record.reader, record.writer]
        : [record.reader],
    ),
    ...(impersonation ? [impersonation.lookup] : []),
    name === "shell" ? credential.signer : credential.link,
    ...(name !== "shell" && gatewayCredential ? [gatewayCredential.link] : []),
    ...(name === "home" ? [homeCredential.signer] : []),
  ];
}

/**
 * What the gateway links to prove a User to the Apps (ADR 0101): `Auth0`,
 * for its domain, and two that are the gateway's alone, `GatewayAuth`, to
 * swap a token, and `GatewayCredentialSigner`, to sign with. Nothing on a
 * stage without a gateway.
 */
export function gatewayLinks() {
  if (!declared?.gatewayAuth || !declared.gatewayCredential) return [];
  return [
    declared.auth0Link,
    declared.gatewayAuth.link,
    declared.gatewayCredential.signer,
  ];
}

/**
 * The links' properties that every External App rebuilds its own from (ADR
 * 0025), which `infra/platform.ts` publishes: `Auth0`'s, `SignOutRecord`'s,
 * `Credential`'s (the public keys alone, ADR 0091), `HomeCredential`'s
 * (Home's public keys and client id, ADR 0107), on a stage with the MCP
 * gateway `GatewayCredential`'s (ADR 0101), and off `qa`
 * `ImpersonationRecord`'s and `ImpersonationLookup`'s.
 * Undefined on deployed stages without a domain.
 */
export function sharedLinkProperties() {
  if (!declared) return undefined;
  const {
    auth0Link,
    signOutRecord,
    impersonation,
    credential,
    gatewayCredential,
    homeCredential,
  } = declared;
  return {
    Auth0: auth0Link.properties,
    SignOutRecord: signOutRecord.reader.properties,
    Credential: credential.link.properties,
    HomeCredential: homeCredential.properties,
    ...(gatewayCredential && {
      GatewayCredential: gatewayCredential.link.properties,
    }),
    ...(impersonation && {
      ImpersonationRecord: impersonation.record.reader.properties,
      ImpersonationLookup: impersonation.lookup.properties,
    }),
  };
}

/**
 * Access's link to Auth0's Management API, `AccessManagement`, which no other
 * package gets, except Access's own `AccessSubscriber`. Nothing on deployed
 * stages without a domain.
 */
export function accessManagementLinks() {
  return declared ? [declared.accessManagement] : [];
}

/**
 * Settings' link to Auth0's Management API, `SettingsManagement`, which no
 * other package gets. Nothing on deployed stages without a domain.
 */
export function settingsManagementLinks() {
  return declared ? [declared.settingsManagement] : [];
}

/**
 * What Settings lists a User's Connections by, and Settings and Access end
 * them by (ADR 0102), `Connections`: the gateway's address and the approved
 * External agents, by the client ids Auth0 gave them. Nothing on a stage without a gateway.
 */
export function connectionsLinks() {
  return declared?.connections ? [declared.connections] : [];
}

/**
 * Service's link to Auth0's Management API, `ServiceManagement`, which no
 * other package gets. Nothing on deployed stages without a domain.
 */
export function serviceManagementLinks() {
  return declared ? [declared.serviceManagement] : [];
}

/**
 * The id of Access's sign-in client, which is enabled on the database
 * connection, for `AccessSubscriber` on `qa` to request Change Password
 * emails as. Undefined on deployed stages without a domain.
 */
export function accessSignInClientId() {
  return declared?.clients.access.client.clientId;
}
