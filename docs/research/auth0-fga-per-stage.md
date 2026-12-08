# What does Auth0 FGA need for one store per deployed stage?

Research for [#311](https://github.com/recipher/poc/issues/311), part of the map [#309](https://github.com/recipher/poc/issues/309). Researched 2026-12-08 against the Auth0 FGA docs at `docs.fga.dev`, the OpenFGA docs, `openfga/terraform-provider-openfga` v0.5.2 and the npm package `pulumi-openfga` 0.5.7. This repo pins SST 4.17.2 (`sst.config.ts`).

## Answer

- **Plans.** Only two plans are public. The **Free Trial** has no time limit, no SLA and community support. It allows **10 stores**, **100 monthly active users per store**, 50,000 tuples, and **ListObjects at 10 requests a minute**. **Enterprise** is "required to use Auth0 FGA" in production. Its price is not published. It allows **20 stores**, 10 million tuples, and ListObjects at 20 requests a second. Rate limits apply per store ([Subscription Plans](https://docs.fga.dev/subscription-plans)).
- **Regions.** The public cloud offers US, Europe and Australia. Europe is hosted in **AWS `eu-west-1` (Ireland) and `eu-central-1` (Frankfurt)** ([Latency tests](https://docs.fga.dev/best-practices/latency-tests)). There is no London: a UK region needs the Private Cloud add-on to Enterprise ([Subscription Plans](https://docs.fga.dev/subscription-plans)). Our Lambdas in `eu-west-2` will call `https://api.eu1.fga.dev`.
- **Stores and client credentials are dashboard-only.** "The Auth0 FGA API does not support the `store` methods or API Endpoints: `store list`, `store create`, `store import`, `store get` and `store delete`" ([CLI](https://docs.fga.dev/getting-started/cli)). Auth0 says the Terraform provider "cannot perform actions such as creating a store", that "A centralized, account-level Management API for FGA is not currently available", and that API clients "must be created directly through the dashboard" ([Auth0 support: Terraform provider](https://support.auth0.com/center/s/article/Managing-Auth0-FGA-Infrastructure-with-the-OpenFGA-Terraform-Provider)). **So SST/Pulumi cannot create a stage's store or its credentials.** Someone creates each one by hand, then feeds the Store ID, Client ID and Client Secret in as `sst.Secret`s.
- **The model can be deployed from code.** You write it with `WriteAuthorizationModel` (CLI `fga model write`, an SDK, or Terraform/Pulumi `openfga_authorization_model`). Models are immutable: every write creates a new version with its own ID, so you pin that ID in configuration ([Immutable models](https://docs.fga.dev/modeling/immutable-models)).
- **One store per stage doesn't fit personal stages.** The 10 or 20 store cap, hand-made stores and clients, and per-store MAU counting all work against a store per developer. Read together, they point at Auth0 FGA for `qa` (and production) only, with a local OpenFGA for personal stages, Isolation and e2e. That is an inference from these limits, not a statement from the docs.
- **ListObjects on the Free Trial (10 a minute per store) can't back a per-request navigation check.** Check and BatchCheck (20 a second on the trial, 500 on Enterprise) can. See [ListObjects and the navigation](#7-listobjects-and-the-navigation-does-this-user-see-any-worker-or-account).

## 1. Plans, limits and pricing

From [Auth0 FGA Subscription Plans](https://docs.fga.dev/subscription-plans). "Rate limits are per store."

| Entity                             | Free Trial            | Enterprise                   |
| ---------------------------------- | --------------------- | ---------------------------- |
| WriteAuthorizationModel            | 10 / min              | 10 / min                     |
| ReadAuthorizationModel (one by ID) | 30 / min              | 120 / min                    |
| ReadAuthorizationModels (list)     | 30 / min              | 30 / min                     |
| Check & BatchCheck (\*)            | 20 / s                | 500 / s                      |
| Read                               | 25 / s                | 100 / s                      |
| Write                              | 20 / s                | 150 / s                      |
| Expand                             | 30 / min              | 30 / min                     |
| ReadChanges                        | 5 / s                 | 10 / s                       |
| **ListObjects**                    | **10 / min**          | **20 / s**                   |
| ListUsers                          | 10 / min              | 5 / s                        |
| Model size (serialized)            | 400 KB                | 400 KB                       |
| Tuples per Write transaction       | 40                    | 40                           |
| Total tuples                       | 50,000                | 10 million, more purchasable |
| Monthly active users               | 100                   | Per contract                 |
| **Stores**                         | **10**                | **20**                       |
| Regions                            | US, Europe, Australia | US, Europe, Australia (AWS)  |

(\*) "Each check sent in the `checks` array of `BatchCheck` applies to the overall `Check` rate limit."

- **The Free Trial** "is currently not time-limited. We reserve the right to limit the trial period in the future." It "does not have an SLA", and its support is the Auth0 Community.
- **Enterprise**: "An enterprise contract is required to use Auth0 FGA". No price is published: Auth0/Okta customers ask their account executive. Neither auth0.com/pricing nor the FGA docs list a price.
- **Higher limits** are "exclusively available to FGA Enterprise subscription plans". They come through the account executive and "cannot be made infinite" ([Auth0 support: FGA Rate Limit Increases](https://support.auth0.com/center/s/article/FGA-Rate-Limit-Increases)).
- **Write limits count tuples, not requests.** A Write of 10 tuples uses 10 operations ([Auth0 support: FGA Tuple Rate Limits](https://support.auth0.com/center/s/article/auth0-fga-tuple-rate-limits)).
- **MAU** counts the distinct `user` values sent to Check, BatchCheck and ListObjects in a store each month. "MAU are counted per store", so one person counts once in each store. `user:*` and `group:a#member` each count as a user ([Subscription Plans](https://docs.fga.dev/subscription-plans)). The trial's 100 MAU per store would cover `qa`'s seeded and test Users, but not real traffic.
- **The store cap is account-wide.** A store is shared by everyone with access to the Customer Account ([Manage Stores](https://docs.fga.dev/intro/stores)). The plan counts 10 or 20 stores per account.
- **Permissions Index** (pre-computed permissions for search) is not available on the trial. Enterprise includes one index with one relation ([Subscription Plans](https://docs.fga.dev/subscription-plans)).
- **Private Cloud** is an Enterprise add-on on dedicated infrastructure. Rate limits, tuples and MAU are set by contract, and it still allows 20 stores. Its regions include **UK**, Ireland and Germany ([Subscription Plans](https://docs.fga.dev/subscription-plans), [Private Cloud](https://docs.fga.dev/private-cloud)).

## 2. Regions and data residency

- **Public cloud:** "When creating a Auth0 FGA store, you can pick a jurisdiction (US, Europe, Australia). These are hosted in AWS us-east-1, us-west-2 for US; eu-west-1 and eu-central-1 for Europe; and ap-southeast-2 and ap-southeast-4 for Australia" ([Latency tests](https://docs.fga.dev/best-practices/latency-tests)).
- **Active-active, eventually consistent.** "Auth0 FGA is always deployed in at least two cloud regions in active-active mode" ([Private Cloud](https://docs.fga.dev/private-cloud)). Requests from one cloud region always route to the same FGA region, so "the replication lag will be negligible" ([Consistency modes](https://docs.fga.dev/writing-data/consistency-modes)). Our stages run in one region, `eu-west-2`.
- **Endpoints by jurisdiction** ([Getting your API keys](https://docs.fga.dev/integration/getting-your-api-keys)):

  | Variable               | Europe                     |
  | ---------------------- | -------------------------- |
  | `FGA_API_URL`          | `https://api.eu1.fga.dev`  |
  | `FGA_API_AUDIENCE`     | `https://api.eu1.fga.dev/` |
  | `FGA_API_TOKEN_ISSUER` | `auth.fga.dev`             |

  The legacy issuer `fga.us.auth0.com` was switched off on 2026-04-15 ([Token issuer notice](https://docs.fga.dev/notices/token-issuer-migration)). Use `auth.fga.dev`.

- **The FGA account is separate from the Auth0 tenant.** It lives at `dashboard.fga.dev`, with its own members and roles ([Manage Account](https://docs.fga.dev/dashboard/account)). The only link to a tenant is Relationship Sync, which is "currently in Beta, available to a limited set of customers, and not yet recommended for production use". "If the FGA data store is located in a different region than your Auth0 tenant, that leads to data transfers between those regions" ([Relationship Sync](https://docs.fga.dev/relationship-sync/overview)).

## 3. Creating stores and client credentials

- **Stores: dashboard only.** In the dashboard, open the **STORES** selector, choose **Create new store**, enter a name and click **Finish** ([Manage Stores](https://docs.fga.dev/intro/stores)). The API and CLI don't support store create, list, get, import or delete on Auth0 FGA ([CLI](https://docs.fga.dev/getting-started/cli)). Those methods exist only on self-hosted OpenFGA.
- **A dashboard bug:** "There is a known issue where the Dashboard only allows selecting between the first 6 stores created" ([Manage Stores](https://docs.fga.dev/intro/stores)).
- **Clients: dashboard only, one store each.** On a store's **Settings** page, click **Create Client**, name it and choose its permission sets. The popup then shows Store ID, Client ID and Client Secret. "You will not be able to see the client secret again after this step." Secrets can be rotated and clients deleted. A store can have several clients, each with its own permissions. The "Write and delete tuples" permission can be limited to up to 15 modules of a modular model ([Credentials](https://docs.fga.dev/intro/credentials)).
- **Runtime auth** is an OAuth client-credentials grant at `https://auth.fga.dev/oauth/token` ([Getting your API keys](https://docs.fga.dev/integration/getting-your-api-keys)). Create the SDK client once and reuse it, because it caches the token and the connection pool ([Latency tests](https://docs.fga.dev/best-practices/latency-tests)). That means one client per Lambda container.
- **Removing a dashboard member doesn't revoke API access.** Secrets they saw still work until rotated ([Manage Account](https://docs.fga.dev/dashboard/account)).

## 4. Provisioning from SST/Pulumi

- **The Terraform provider exists.** `openfga/terraform-provider-openfga` v0.5.2 (2026-11-17), maintained under the OpenFGA org. It has the resources `openfga_store`, `openfga_authorization_model` and `openfga_relationship_tuple`. Its data sources include `authorization_model_document` (DSL to JSON), `check_query` and `list_objects_query`. It authenticates with `client_id`, `client_secret`, `api_token_issuer`, `api_audience` and `api_url`, or the `FGA_*` environment variables ([provider docs](https://github.com/openfga/terraform-provider-openfga/tree/main/docs)).
- **Against Auth0 FGA, `openfga_store` and the `store`/`stores` data sources won't work**, because those API methods aren't supported (section 3). Auth0's own article confirms the provider "cannot perform actions such as creating a store" ([Auth0 support](https://support.auth0.com/center/s/article/Managing-Auth0-FGA-Infrastructure-with-the-OpenFGA-Terraform-Provider)). The model and tuple resources take a `store_id`, so they can target a hand-made store.
- **No first-party Pulumi provider.** `@pulumi/openfga` doesn't exist on npm. The only Pulumi package is the community `pulumi-openfga` 0.5.7, which is "dynamically bridged from the Terraform OpenFGA provider". It is published from a single maintainer's `pulumi-any-terraform` repo. SST's provider docs only cover providers from its Directory, via `sst add`, and don't say whether bridged Terraform providers work ([SST Providers](https://sst.dev/docs/providers/)). Treat it as unverified.
- **Alternatives that avoid the community package:**
  - Call `fga model write` (CLI) or the JS SDK's `writeAuthorizationModel` from a deploy step, much as `<App>Migrator` runs migrations today.
  - Use a Pulumi dynamic resource that calls the SDK.

  Either way, the stage's store ID and a client with model-write permission come in as secrets.

- **What must be set up by hand for each stage:** one store and at least one client, in the EU jurisdiction. Possibly two clients: a runtime one that checks and writes tuples, and a deploy one that writes the model.

## 5. Deploying and versioning the model

- **Models are immutable.** "Authorization Models in Auth0 FGA are immutable, they are created once and then can no longer be deleted or modified. Each time you write an authorization model, a new version is created" ([Immutable models](https://docs.fga.dev/modeling/immutable-models)). `ReadAuthorizationModels` lists the newest first, 50 per page. Model IDs are ULIDs, so their creation time can be decoded.
- **Pin the model ID.** Check, ListObjects, ListUsers, Expand and Write accept `authorization_model_id`. Without it, FGA uses the latest model. Auth0 recommends you "pin the authorization model ID alongside the store ID in your configuration management system" ([Immutable models](https://docs.fga.dev/modeling/immutable-models)). Pinning also saves "an extra database read to fetch the latest model" ([Latency tests](https://docs.fga.dev/best-practices/latency-tests)).
- **Migrations are expand and contract, like a database** ([Model migrations](https://docs.fga.dev/modeling/migrating/migrating-models)):
  - To add a type or relation: write the new model, write its tuples, change the code, then switch to the new model ID.
  - To delete one: write the model without it, stop using it, switch the ID, then delete its tuples. Tuples that don't fit the model are ignored, but they slow evaluation.
  - Renaming takes a copy of the tuples first ([Migrating relations](https://docs.fga.dev/modeling/migrating/migrating-relations)).

  This matches ADR 0012's rule that each deploy stays compatible with the code one deploy behind.

- **Write limit:** 10 `WriteAuthorizationModel` calls a minute per store, on both plans. That is no constraint for one write per deploy.
- **Tests:** a `.fga.yaml` store file holds a model, tuples and assertions. `fga model test` runs it, and `fga store import` loads it into a store. On Auth0 FGA, `store import` is unsupported ([Store file format](https://docs.fga.dev/modeling/store-file-format), [CLI](https://docs.fga.dev/getting-started/cli)), so this only works against local OpenFGA.
- **In the dashboard,** the Model Explorer saves DSL as a new version and lists every version read-only ([Managing models](https://docs.fga.dev/intro/models)). Edits made there would drift from the code, so the code should be the only writer.

## 6. Latency, rate limits and consistency

- **Latency figures:** none published. "You can't answer 'what is the latency of a database?' … without additional context." It depends on model complexity, how tuples are distributed, the mix of queries, and how often the cache hits. Check is "designed to resolve … at high scale with low latency, but ListObjects/ListUsers are expensive to resolve and are generally called much less frequently". Negative checks cost more than positive ones. Each response carries an `fga-query-duration-ms` header for the server-side time ([Latency tests](https://docs.fga.dev/best-practices/latency-tests)).
- **Physical distance:** our servers are in London and the EU stores in Ireland or Frankfurt. Measure it from a Lambda in `eu-west-2`, as the docs advise: "Running tests from your local machine won't provide an accurate representation".
- **Ramp-up:** "Auth0 FGA infrastructure gradually scales up on demand. During the ramp up period, you will hit lower rate-limits". The docs advise ramping up "by 100 RPS every minute" ([Latency tests](https://docs.fga.dev/best-practices/latency-tests)).
- **BatchCheck** takes at most 50 checks per request. The SDK splits larger batches, by default `maxBatchSize: 50` and `maxParallelRequests: 10`. Each check counts against the Check rate ([BatchCheck API](https://docs.fga.dev/api/service/relationship-queries/batch-check)).
- **Errors:** too many requests returns HTTP 429, `rate_limit_exceeded`. Queries can also fail with `throttled_timeout_error`, "timeout due to throttling on complex request" ([Check API](https://docs.fga.dev/api/service/relationship-queries/check)).
- **Consistency** ([Consistency modes](https://docs.fga.dev/writing-data/consistency-modes)):
  - FGA has a database-level cache and a sub-problem cache, "Each cache has a TTL of 10 seconds". So a deleted tuple "might be returned for up to 20 seconds".
  - Read, Check, Expand, ListObjects and ListUsers accept `consistency`. The default, `MINIMIZE_LATENCY`, serves from cache. `HIGHER_CONSISTENCY` "will skip the cache and query the database directly", but "Always specifying `HIGHER_CONSISTENCY` will have a significant impact in performance".
  - The docs suggest choosing per request: use `HIGHER_CONSISTENCY` only when the resource changed within the cache TTL, judged from a `modified` timestamp.
  - `HIGHER_CONSISTENCY` doesn't get past replication lag between regions, but that lag is negligible from a single region.
  - So after a Write (for example Access making an Owner when an Event arrives), a default Check can say `false` for up to about 20 s. The writer, or the page right after, should ask for `HIGHER_CONSISTENCY`.

## 7. ListObjects and the navigation ("does this User see any Worker or Account?")

**Rate limits, per store** ([Subscription Plans](https://docs.fga.dev/subscription-plans)):

| API                         | Free Trial             | Enterprise             |
| --------------------------- | ---------------------- | ---------------------- |
| ListObjects                 | **10 / minute**        | 20 / second            |
| StreamedListObjects         | not listed (see below) | not listed (see below) |
| ListUsers                   | 10 / minute            | 5 / second             |
| Check & BatchCheck (shared) | 20 / second            | 500 / second           |

- **StreamedListObjects** is marked "[EXPERIMENTAL]". The plans page has no row for it, so its limit is undocumented. Don't assume it escapes the ListObjects limit ([Streamed ListObjects API](https://docs.fga.dev/api/service/relationship-queries/streamed-list-objects)).
- **Higher limits** are Enterprise-only, by contract ([Auth0 support](https://support.auth0.com/center/s/article/FGA-Rate-Limit-Increases)).
- **Result and time caps:**
  - ListObjects: "The number of objects in the response array is at most 10000, and is limited by an execution timeout of 3 seconds, whichever is hit first" ([ListObjects API](https://docs.fga.dev/api/service/relationship-queries/list-objects)). A truncated response doesn't say it was truncated: "ListObjects will return the results found within the time allotted (`3s`)" ([Relationship queries](https://docs.fga.dev/writing-data/advanced/check-read-expand)).
  - StreamedListObjects: "The number of results returned is only limited by an execution timeout of 3 seconds."
  - BatchCheck: at most 50 checks per request (section 6).
  - Contextual tuples: at most 100 per Check or ListObjects request (`ContextualTupleKeys.tuple_keys` `maxItems: 100` in both API schemas).
  - Self-hosted OpenFGA defaults differ: `listObjectsMaxResults` is 1000, `listObjectsDeadline` is 3s and `maxChecksPerBatchCheck` is 50 ([OpenFGA configuration](https://openfga.dev/docs/getting-started/setup-openfga/configuration)). A local OpenFGA truncates ListObjects at 1000 where Auth0 FGA truncates at 10000.
- **Contextual tuples and consistency don't change the limits.** Neither the plans page nor the API reference says either one alters a rate limit or a cap. Each ListObjects call counts once, whatever it carries. `HIGHER_CONSISTENCY` skips the cache, which costs latency, and ListObjects caches "for a short time" by default ([ListObjects API](https://docs.fga.dev/api/service/relationship-queries/list-objects)). Every ListObjects call also counts toward MAU.
- **Cost:** "the performance characteristics of a List Objects request vary drastically depending on your authorization model complexity and tuple distribution". "Relations with `and` or `but not` are more expensive to evaluate than relations with `or`" ([Search with permissions](https://docs.fga.dev/integration/advanced/search-with-permissions)).

**What this means for the navigation.** These are inferences from the limits above.

- **On the trial, ListObjects can't run per request.** At 10 a minute per store, a `qa` sidebar that runs ListObjects on every page load would hit 429 after about ten page views a minute across all Users. On Enterprise, 20 a second is workable only with caching.
- **Answer "any?" with Check or BatchCheck instead**, which allow 20 or 500 a second, shared by both. Three ways to do that:
  - **Model a relation that answers it.** For example, an Administrator relation, and a relation on a singleton object or on the User that an Owner or Account Owner holds. Then each item of the sidebar is one Check. One BatchCheck of up to 50 covers the whole sidebar.
  - **Search, then check** ("Option 1", which Auth0 recommends for most cases): the App's database already knows candidate IDs (for example, Workers whose Owner is the User). BatchCheck those IDs.
  - **Cache the answer in the Session** for a short time, accepting the eventual consistency described in section 6.
- **ListObjects stays the tool for listing records**, where a Worker or Account list page shows only what the User sees. On the trial it allows only about one list page view every 6 seconds per stage. Auth0 itself recommends "Search then Check" with BatchCheck, then ListObjects (scenario C, up to about 1000 objects) or the Permissions Index or a local index from ReadChanges when there are many ([Search with permissions](https://docs.fga.dev/integration/advanced/search-with-permissions)).

## 8. One store per stage: what fits

| Stage                       | Auth0 FGA store?                                                                        | Why                                                                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Production                  | Yes, EU, Enterprise                                                                     | The trial has no SLA and Auth0 requires a contract for production use                                                                                                      |
| `qa`                        | Yes, EU (trial or Enterprise)                                                           | One hand-made store and client. Trial limits fit light test traffic, but not ListObjects on every page                                                                     |
| Personal stages (`sst dev`) | Possible but poor: one hand-made store and client per developer, from a cap of 10 or 20 | No API to create stores, MAU counted per store, the dashboard selector shows only 6 stores. Local OpenFGA (Docker, like Postgres) fits better, and so do e2e and Isolation |

Running OpenFGA locally, and how e2e and `@poc/stub` would use it, is the separate OpenFGA research on the map.

## Sources

- Auth0 FGA docs: [Subscription Plans](https://docs.fga.dev/subscription-plans), [Manage Stores](https://docs.fga.dev/intro/stores), [Credentials](https://docs.fga.dev/intro/credentials), [Getting your API keys](https://docs.fga.dev/integration/getting-your-api-keys), [CLI](https://docs.fga.dev/getting-started/cli), [Managing models](https://docs.fga.dev/intro/models), [Immutable models](https://docs.fga.dev/modeling/immutable-models), [Model migrations](https://docs.fga.dev/modeling/migrating/migrating-models), [Store file format](https://docs.fga.dev/modeling/store-file-format), [Consistency modes](https://docs.fga.dev/writing-data/consistency-modes), [Latency tests](https://docs.fga.dev/best-practices/latency-tests), [Relationship queries](https://docs.fga.dev/writing-data/advanced/check-read-expand), [Search with permissions](https://docs.fga.dev/integration/advanced/search-with-permissions), APIs for [Check](https://docs.fga.dev/api/service/relationship-queries/check), [BatchCheck](https://docs.fga.dev/api/service/relationship-queries/batch-check), [ListObjects](https://docs.fga.dev/api/service/relationship-queries/list-objects) and [Streamed ListObjects](https://docs.fga.dev/api/service/relationship-queries/streamed-list-objects), [Private Cloud](https://docs.fga.dev/private-cloud), [Manage Account](https://docs.fga.dev/dashboard/account), [Relationship Sync](https://docs.fga.dev/relationship-sync/overview), [Token issuer notice](https://docs.fga.dev/notices/token-issuer-migration)
- Auth0 support: [Terraform provider and FGA](https://support.auth0.com/center/s/article/Managing-Auth0-FGA-Infrastructure-with-the-OpenFGA-Terraform-Provider), [Tuple rate limits](https://support.auth0.com/center/s/article/auth0-fga-tuple-rate-limits), [Rate limit increases](https://support.auth0.com/center/s/article/FGA-Rate-Limit-Increases)
- OpenFGA: [Server configuration](https://openfga.dev/docs/getting-started/setup-openfga/configuration), [terraform-provider-openfga docs](https://github.com/openfga/terraform-provider-openfga/tree/main/docs)
- npm: `pulumi-openfga` 0.5.7 (`npm view pulumi-openfga`), from `github.com/hckhanh/pulumi-any-terraform`
- SST: [Providers](https://sst.dev/docs/providers/)
