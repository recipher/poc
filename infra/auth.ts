// Sign-in with Auth0 (ADRs 0004 and 0005): each package's Auth0 client, the
// tenant's settings, the roles and their claim, the `qa` custom domain and
// Change Password email, the
// sign-out record, Impersonation's record and lookup client (ADR 0015, off
// `qa`), and the links that hand them to the packages. Only stages
// with a Shell URL (`qa` and `sst dev`) get any of it; deployed stages without
// a domain get nothing, and their packages refuse every page.

import fs from "node:fs";
import path from "node:path";
import util from "node:util";

import {
  hostname,
  type Package,
  packageUrl,
  qaZone,
  qaZoneName,
  shellUrl,
} from "./domain";
import { auth0IdleTimeoutHours, auth0SessionLifetimeHours } from "./lifetimes";
import { titleCase } from "./names";

const packages: Package[] = [
  "shell",
  "home",
  "worker",
  "account",
  "access",
  "service",
];

/**
 * The link names: `ShellAuth`, `HomeAuth`, `WorkerAuth`, `AccountAuth`,
 * `AccessAuth`, `ServiceAuth`.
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

  new auth0.Tenant(
    "Auth0Tenant",
    {
      sessionLifetime: auth0SessionLifetimeHours,
      idleSessionLifetime: auth0IdleTimeoutHours,
    },
    opts,
  );

  // Auth0's default database connection. `infra/` doesn't own it, so each
  // client is enabled on it one by one: the authoritative
  // `auth0.ConnectionClients` would disable every other client on it, such as
  // other developers' stages sharing the dev tenant.
  const connection = auth0.getConnectionOutput(
    { name: "Username-Password-Authentication", skipEnabledClients: true },
    opts,
  );

  declareRoles(opts);

  if ($app.stage === "qa") declareChangePasswordEmail(opts);

  const clients = Object.fromEntries(
    packages.map((name) => {
      // Every package with Auth0 has a URL, since the Shell does.
      const url = packageUrl(name)!;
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

  const signOutRecord = new sst.aws.Dynamo("SignOutRecord", {
    fields: { sid: "string" },
    primaryIndex: { hashKey: "sid" },
    ttl: "expiresAt",
  });

  const accessManagement = declareAccessManagement(tenantDomain, opts);

  const impersonation = sharesDevTenant()
    ? declareImpersonation(tenantDomain, opts)
    : [];

  return { auth0Link, clients, signOutRecord, accessManagement, impersonation };
}

/**
 * Impersonation's infrastructure (ADR 0015), off `qa` only: the record of
 * running Impersonations, keyed by the Session's `sid` and expiring after
 * Auth0's absolute session lifetime (`impersonationRecordTtlSeconds`), and
 * a read-only machine-to-machine client for Auth0's Management API, to look
 * up the Users that may be impersonated. The client is separate from
 * Access's, whose link stays Access's alone, and has only `read:users` and
 * `read:roles`. Its link, `ImpersonationLookup`, has the tenant's canonical
 * domain, as `AccessManagement`'s does.
 */
function declareImpersonation(
  tenantDomain: sst.Secret,
  opts: { provider: auth0.Provider },
) {
  const record = new sst.aws.Dynamo("ImpersonationRecord", {
    fields: { sid: "string" },
    primaryIndex: { hashKey: "sid" },
    ttl: "expiresAt",
  });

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
      scopes: ["read:users", "read:roles"],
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

  return [record, lookup];
}

/**
 * Access's own machine-to-machine client for Auth0's Management API (ADR
 * 0008), separate from its sign-in client, which stays an ordinary web client
 * with no grant. Granted only what Access does with Users: read (and look up
 * by email), invite (create and a password-change ticket), block, and create
 * Owners' Users, marking a `qa` Owner until their email is sent (ADR 0017). Its link, `AccessManagement`, goes to Access and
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
 * The ID token claim with the User's roles. Namespaced, since Auth0
 * restricts a bare `roles`; it needn't resolve. Repeats `@poc/auth`'s
 * `rolesClaim`, which reads it.
 */
const rolesClaim = "https://poc.testglobal.net/roles";

/**
 * Roles (ADR 0004's note): the `administrator` role, whose Users see Access
 * and Service, and a post-login Action that adds the names of the User's roles
 * to every client's ID token. Roles are granted in the dashboard or by a
 * script, not here.
 *
 * Every personal stage shares the dev tenant, where a role's name is unique
 * and a second `administrator` would fail to create. So only `qa` declares
 * the role, on a tenant of its own; personal stages look the dev tenant's up
 * by name, which fails the deploy until it has been made there once (see
 * docs/development.md). The Action is one per stage, named for it, and bound
 * with `TriggerAction`, which adds it to the post-login trigger: the
 * authoritative `TriggerActions` would unbind every other stage's. Several
 * stages' Actions on the dev tenant set the same claim, which is harmless.
 */
function declareRoles(opts: { provider: auth0.Provider }) {
  const administrator = "administrator";
  if ($app.stage === "qa") {
    new auth0.Role(
      "AdministratorRole",
      { name: administrator, description: "Manages Users in Access" },
      opts,
    );
  } else {
    auth0.getRoleOutput({ name: administrator }, opts);
  }

  const action = new auth0.Action(
    "RolesClaimAction",
    {
      name: `poc-${$app.stage}-roles-claim`,
      runtime: "node22",
      // Deploys each new version, which a bound Action runs at once.
      deploy: true,
      supportedTriggers: { id: "post-login", version: "v3" },
      code: `exports.onExecutePostLogin = async (event, api) => {
  api.idToken.setCustomClaim(${JSON.stringify(rolesClaim)}, event.authorization?.roles ?? []);
};
`,
    },
    opts,
  );

  new auth0.TriggerAction(
    "RolesClaimBinding",
    { trigger: "post-login", actionId: action.id },
    opts,
  );
}

/**
 * `qa`'s Change Password email (Auth0's `reset_email` template), which
 * `AccessSubscriber` requests for each new Owner (ADR 0017), and "Forgot
 * password" sends too, so it reads as both a welcome and a reset. Its link
 * lasts five days, as an invitation's does, and lands on the Shell once the
 * password is set. The template is tenant-wide, so, as with the
 * `administrator` role, only `qa` manages it: the dev tenant's is shared
 * and owned by no stage. Auth0 sends it through the tenant's email
 * provider, Mailtrap, set up outside the code.
 */
function declareChangePasswordEmail(opts: { provider: auth0.Provider }) {
  new auth0.EmailTemplate(
    "ChangePasswordEmail",
    {
      template: "reset_email",
      enabled: true,
      syntax: "liquid",
      from: `poc <no-reply@${qaZoneName}>`,
      subject: "Set your poc password",
      body: changePasswordBody,
      resultUrl: shellUrl(),
      urlLifetimeInSeconds: 5 * 24 * 60 * 60,
      includeEmailInRedirect: false,
    },
    opts,
  );
}

/** The Change Password email's body, in Liquid: `url` is the link. */
const changePasswordBody = `<html>
  <body style="font-family: sans-serif; line-height: 1.5">
    <p>Hello{% if user.name and user.name != user.email %} {{ user.name }}{% endif %},</p>
    <p>
      Use the link below to set a password for <strong>{{ user.email }}</strong>
      and sign in to poc. If you've just been given access, this is where you
      choose your first password. If you asked to reset it, this replaces your
      old one.
    </p>
    <p><a href="{{ url }}">Set your password</a></p>
    <p>The link works for five days. If you weren't expecting this email, you
      can ignore it: nothing changes until the link is used.</p>
  </body>
</html>
`;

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
 * Nothing on deployed stages without a domain.
 */
export function authLinks(name: Package) {
  if (!declared) return [];
  return [
    declared.auth0Link,
    declared.clients[name].link,
    declared.signOutRecord,
    ...declared.impersonation,
  ];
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
 * The id of Access's sign-in client, which is enabled on the database
 * connection, for `AccessSubscriber` on `qa` to request Change Password
 * emails as. Undefined on deployed stages without a domain.
 */
export function accessSignInClientId() {
  return declared?.clients.access.client.clientId;
}

/**
 * `POC_IMPERSONATE`, the Users an Administrator may impersonate (ADR 0015),
 * under `sst dev` only (`$dev`: `$cli.command` isn't "dev" there), for the
 * Shell and every App. Each honours it only on a
 * dev server. From the developer's own environment, else the root `.env` (see
 * `.env.example`): `sst dev` doesn't load `.env` into the config's
 * environment, though `sst shell` (each App's `dev:isolated`) does.
 */
export function impersonationEnvironment(): { POC_IMPERSONATE?: string } {
  const emails = $dev
    ? (process.env.POC_IMPERSONATE ?? dotEnv().POC_IMPERSONATE)
    : undefined;
  return emails ? { POC_IMPERSONATE: emails } : {};
}

function dotEnv(): Record<string, string | undefined> {
  const file = path.join($cli.paths.root, ".env");
  return fs.existsSync(file)
    ? util.parseEnv(fs.readFileSync(file, "utf8"))
    : {};
}
