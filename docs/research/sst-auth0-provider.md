# Can SST v4 manage Auth0 through the Pulumi `auth0` provider?

Research for [#4](https://github.com/recipher/poc/issues/4), part of the map [#1](https://github.com/recipher/poc/issues/1). Researched 2026-12-03 against SST 4.17.2 (this repo's pin), `pulumi/pulumi-auth0` v3.57.0 and `auth0/terraform-provider-auth0` v1.64.0, the Terraform provider that the Pulumi one is bridged from.

## Answer

**Yes.** `sst add auth0` adds the Pulumi provider. `infra/` can then create, for each stage:

- an `auth0.Client` per package (the Shell and each App), with its callback, logout and web-origin URLs;
- the client's secret, read back through `auth0.ClientCredentials` (or `auth0.getClientOutput`) and handed to the `sst.aws.React` package through a `link` or `environment`;
- an `auth0.CustomDomain`, an `aws.route53.Record` in the `qa.testglobal.net` zone, and an `auth0.CustomDomainVerification` that waits for the record.

To reach the two tenants, create an explicit `new auth0.Provider(...)` and pick its credentials by stage. The best source for those credentials is an `sst.Secret` per value, set once for `qa` and once as a `--fallback` for dev stages.

Two things work against expectation:

- `sst dev` **does deploy** the Auth0 resources. They land in the developer's personal stage, not in a stage called `dev`.
- **The client secret needs `read:client_keys`** (or `read:client_credentials`) on the management client. Without that scope it comes back as an empty string.

## 1. Adding the provider

- Run `sst add auth0`. It adds the provider to `providers` in `sst.config.ts`, installs it and adds the `auth0` global. Don't `import` the package in `sst.config.ts`. Pin with `providers: { auth0: { version: "<v>" } }`, then run `sst install` after changing it. ([SST: Providers](https://sst.dev/docs/providers/), [SST: Config](https://sst.dev/docs/reference/config/))
- Use resources only inside `run()`, which already loads `infra/*.ts` ([SST: Config](https://sst.dev/docs/reference/config/)).
- The provider manages a tenant through the Auth0 Management API. It covers clients, client grants, resource servers, connections and custom domains, among others. ([terraform-provider-auth0 docs/index.md](https://github.com/auth0/terraform-provider-auth0/blob/main/docs/index.md))

## 2. Provider credentials, and picking a tenant per stage

Provider options ([Pulumi registry: auth0 configuration](https://www.pulumi.com/registry/packages/auth0/installation-configuration/)):

| Option                                                    | Env var                                   | Note                                                                                              |
| --------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `domain`                                                  | `AUTH0_DOMAIN`                            | Tenant domain                                                                                     |
| `clientId` / `clientSecret`                               | `AUTH0_CLIENT_ID` / `AUTH0_CLIENT_SECRET` | Machine-to-machine client                                                                         |
| `apiToken`                                                | `AUTH0_API_TOKEN`                         | Takes precedence over client id/secret. Tokens expire, so it's a poor fit for unattended deploys. |
| `clientAssertionPrivateKey` / `clientAssertionSigningAlg` | `AUTH0_CLIENT_ASSERTION_*`                | Private Key JWT instead of a secret                                                               |
| `audience`                                                | `AUTH0_AUDIENCE`                          | Only when calling the Management API through a custom domain                                      |

The provider's docs advise against hard-coding credentials ([docs/index.md](https://github.com/auth0/terraform-provider-auth0/blob/main/docs/index.md)).

SST supports explicit provider instances: create `new auth0.Provider(...)`, then pass `{ provider }` to each resource ([SST: Providers](https://sst.dev/docs/providers/)). The SST docs show no per-stage `providers` config: `app(input)` sees `input.stage`, but its examples only use it for `removal` and `protect` ([SST: Config](https://sst.dev/docs/reference/config/)). So choose the tenant in `run()`.

- **Recommended: an explicit provider fed by `sst.Secret`s.** Create one `sst.Secret` each for `Auth0Domain`, `Auth0ClientId` and `Auth0ClientSecret`. Set the qa tenant's values with `sst secret set … --stage qa`, and the dev tenant's with `sst secret set … --fallback`, so every personal stage uses the dev tenant. "If the secret is not set for a stage, it'll use the fallback value instead". The fallback works only for stages in the same AWS account. Secret values used in the config are encrypted in state. ([SST: Secret](https://sst.dev/docs/component/secret/), [SST: CLI](https://sst.dev/docs/reference/cli/)) A secret's `.value` is an Output that can feed other components' Inputs ([SST: Secret](https://sst.dev/docs/component/secret/)). That Pulumi provider arguments accept Outputs is standard Pulumi behaviour, not something the SST docs show; confirm it when implementing.
- **Alternative: env vars.** Export `AUTH0_DOMAIN`, `AUTH0_CLIENT_ID` and `AUTH0_CLIENT_SECRET` for whichever tenant you're deploying to. That's simpler, but nothing ties the stage to the tenant, so it's easy to deploy `qa` against the dev tenant.

Don't key the tenant on `$app.stage === "dev"`: under `sst dev` the stage is the personal stage (see §5). Key it on `qa` versus everything else, matching `hostname()` in `infra/domain.ts`.

Sketch (not run):

```ts
// infra/auth0.ts
const domain = new sst.Secret("Auth0Domain");
const clientId = new sst.Secret("Auth0ClientId");
const clientSecret = new sst.Secret("Auth0ClientSecret");

export const auth0Provider = new auth0.Provider("Auth0", {
  domain: domain.value,
  clientId: clientId.value,
  clientSecret: clientSecret.value,
});
```

## 3. Management API scopes for the deploying client

Auth0's quickstart for the provider creates a Machine-to-Machine application, authorizes it for the **Auth0 Management API**, and grants it **all** scopes ([terraform-provider-auth0 quickstart](https://github.com/auth0/terraform-provider-auth0/blob/main/docs/guides/quickstart.md)). If you'd rather grant only what this design needs:

| Need                                                      | Scopes                                                                                                           | Source                                                                                                                                                                                                                                                   |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create, update and delete applications                    | `create:clients`, `read:clients`, `update:clients`, `delete:clients`                                             | [POST /api/v2/clients](https://auth0.com/docs/api/management/v2/clients/post-clients) (`create:clients`). The rest follow the same CRUD naming.                                                                                                          |
| Read back the client secret                               | `read:client_keys` (or `read:client_credentials`)                                                                | [ClientCredentials](https://www.pulumi.com/registry/packages/auth0/api-docs/clientcredentials/), [getClient](https://www.pulumi.com/registry/packages/auth0/api-docs/getclient/): "Otherwise, the attribute will contain an empty string."               |
| Set the authentication method (`auth0.ClientCredentials`) | `create:client_credentials`, `read:client_credentials`, `update:client_credentials`, `delete:client_credentials` | [POST /api/v2/clients](https://auth0.com/docs/api/management/v2/clients/post-clients) names `create:client_credentials`. The rest follow the same naming.                                                                                                |
| Custom domain and its verification                        | `create:custom_domains`, `read:custom_domains`, `update:custom_domains`, `delete:custom_domains`                 | [POST custom-domains/{id}/verify](https://auth0.com/docs/api/management/v2/custom-domains/post-verify) needs `create:custom_domains`. [Multiple custom domains](https://auth0.com/docs/customize/custom-domains/multiple-custom-domains) lists all four. |

Each endpoint's page names one scope directly. The full CRUD sets in the table follow Auth0's naming pattern; check them when granting.

## 4. The resources

### Applications (clients) and their URLs

`auth0.Client` takes `callbacks` ("URLs that Auth0 may call back to after a user authenticates"), `allowedLogoutUrls`, `webOrigins` (for web-message response mode), `allowedOrigins` (CORS), `initiateLoginUri` ("Must be HTTPS or an empty string"), `appType` (`regular_web` for a server-side React Router app), `oidcConformant` and `grantTypes` ([docs/resources/client.md](https://github.com/auth0/terraform-provider-auth0/blob/main/docs/resources/client.md), [Pulumi: Client](https://www.pulumi.com/registry/packages/auth0/api-docs/client/)).

The URLs can come from `infra/domain.ts`: `https://poc-<name>.qa.testglobal.net` on `qa`, and `http://localhost:517x` under `$dev`. Other deployed stages have no domain and are out of scope (ADR 0003, map #1). `initiateLoginUri` must be HTTPS, so leave it empty in dev.

### Client secrets

**`auth0.Client` has no client secret attribute** in provider v1+. Its read-only attributes are `id`, `signingKeys` and a few others ([docs/resources/client.md](https://github.com/auth0/terraform-provider-auth0/blob/main/docs/resources/client.md)). You can get the secret in two ways:

- **`auth0.ClientCredentials`** (`clientId`, `authenticationMethod: "client_secret_post"` or `"client_secret_basic"`) has a sensitive `clientSecret`, which is empty without `read:client_keys` or `read:client_credentials`. Its `clientSecretWo` and `clientSecretWoVersion` are write-only, which the Terraform docs say needs Terraform 1.11+. The Pulumi page gives no Pulumi-specific guidance on write-only arguments, so don't rely on them. ([Pulumi: ClientCredentials](https://www.pulumi.com/registry/packages/auth0/api-docs/clientcredentials/), [docs/resources/client_credentials.md](https://github.com/auth0/terraform-provider-auth0/blob/main/docs/resources/client_credentials.md))
- **`auth0.getClientOutput({ clientId })`** returns `clientSecret` under the same scope ([Pulumi: getClient](https://www.pulumi.com/registry/packages/auth0/api-docs/getclient/)).

Either way the secret is generated by Auth0 and stored in Pulumi state. Auth0 recommends letting it generate the secret ([POST /api/v2/clients](https://auth0.com/docs/api/management/v2/clients/post-clients)). The client secrets are therefore **outputs of the Auth0 resources, not SST secrets someone sets by hand**. That changes the map's "client secrets as SST secrets" note: only the provider's own credentials need to be SST secrets.

To hand them to a package, either wrap them in an `sst.Linkable` and `link` it, or put them in `environment`. For a frontend, links are injected as `SST_RESOURCE_*` env vars and are available only on its server ([SST: Linking](https://sst.dev/docs/linking/)). The linking docs don't say whether Pulumi secret outputs get special handling, so treat values in a Lambda's env as readable by anyone with access to the function's configuration.

### Custom domain and Route 53 verification

- Create `auth0.CustomDomain` with `domain` and `type: "auth0_managed_certs"` (Auth0 issues and renews the certificate) or `"self_managed_certs"`. Self-managed certificates need a reverse proxy and an Enterprise subscription. Its outputs include `status` (`pending_verification` → `ready`), `originDomainName` and `verifications[].methods[]`. ([docs/resources/custom_domain.md](https://github.com/auth0/terraform-provider-auth0/blob/main/docs/resources/custom_domain.md), [Auth0: Custom domains](https://auth0.com/docs/customize/custom-domains))
- Each verification method has a `name` (`cname` or `txt`), a `record` (the value to publish) and a `domain` (the record's hostname) ([POST custom-domains/{id}/verify](https://auth0.com/docs/api/management/v2/custom-domains/post-verify)).
- `auth0.CustomDomainVerification` (`customDomainId`, with an optional `create` timeout) runs the verify step. The provider's example creates the DNS record from the verification method first and makes the verification depend on it, with a 15-minute create timeout. ([docs/resources/custom_domain_verification.md](https://github.com/auth0/terraform-provider-auth0/blob/main/docs/resources/custom_domain_verification.md))
- The example uses DigitalOcean. Here it would be an `aws.route53.Record` in the pinned `qaZone` (`Z02698343MTWGK6697R45`), named from the method's `domain` and valued from its `record`. The name must be fully qualified, because the example trims the base domain only for DigitalOcean's relative names. The verification resource should depend on the record (`dependsOn`).
- **Plan:** a free custom domain needs "a valid credit card on file for verification purposes", and the verify call 403s without one ([Auth0: Custom domains](https://auth0.com/docs/customize/custom-domains), [POST custom-domains/{id}/verify](https://auth0.com/docs/api/management/v2/custom-domains/post-verify)). The docs don't name a plan beyond that.
- **Gotcha:** a Management API token obtained through the custom domain must also be used through that domain, or it's rejected. That's what the provider's `audience` option is for. Point the provider at the tenant's canonical domain (`*.auth0.com`) to avoid this. ([Auth0: Custom domains](https://auth0.com/docs/customize/custom-domains))
- Only `qa` needs a custom domain. Dev runs on `localhost`, and the dev tenant is separate. A domain like `poc-auth.qa.testglobal.net` fits the `poc-` prefix rule in `infra/domain.ts`.

## 5. Behaviour under `sst dev` (`$dev`)

- `sst dev` deploys "most of your resources as-is". Frontends with a `dev` prop, like the four `sst.aws.React` packages, run their dev servers locally instead of deploying. ([SST: CLI](https://sst.dev/docs/reference/cli/)) The Auth0 resources aren't frontends, so they are **really created in the dev tenant**, under the developer's personal stage. `$dev` "Returns `true` if the app is running in `sst dev`" ([SST: Global](https://sst.dev/docs/reference/global/)).
- Every developer's personal stage therefore gets its **own set of Auth0 clients** in the shared dev tenant. They all have the same `localhost:5173–5176` URLs, because the ports are fixed. That's harmless, but expect duplicate application names unless the name includes `$app.stage`.
- Links and `environment` still reach the local dev servers, so the Shell and Apps get their client id and secret in dev the same way as on `qa`.
- This repo sets `removal: "remove"` outside production, so `sst remove` deletes a stage's clients. `sst dev` redeploys when `sst.config.ts` changes, and resources removed from the config are removed ([SST: Config](https://sst.dev/docs/reference/config/)).
- Alternative: create the dev clients once, in a shared stage, and look them up from personal stages. The SST docs don't cover this; it's only worth it if per-developer clients cause trouble.

## Open questions for the design

- Which plan each tenant is on. A custom domain needs at least a card on file, and self-managed certificates need Enterprise.
- Whether `qa` and the personal dev stages share an AWS account, which `sst secret set --fallback` depends on.
- Whether Pulumi's bridge supports `clientSecretWo`, which would keep secrets out of state. Unverified.
