# Research: OpenFGA locally and in e2e, against the same code as Auth0 FGA

For [#312](https://github.com/recipher/poc/issues/312), under the map [#309](https://github.com/recipher/poc/issues/309). Researched 2026-12-08 against `openfga/openfga` v1.23.0 (Docker Hub `latest`, 2026-11-20), `@openfga/sdk` 0.9.8 and `@openfga/syntax-transformer` 0.2.3.

## Answer

**Yes.** OpenFGA in Docker can stand in for Auth0 FGA locally and in e2e with the same `@openfga/sdk` client and the same `.fga` model DSL. Auth0 FGA is built on OpenFGA and has "the same core functionality" ([Auth0 FGA vs OpenFGA][vs]). Both serve the same API, defined in `openfga/api`, which Auth0 FGA's own API reference reproduces: the same Check, ListObjects, `contextual_tuples` and `consistency` fields ([proto][proto], [Auth0 FGA ListObjects reference][a0-lo]). Five things differ: the credentials, the URL, how stores are made, the limits, and the caching. All five can live in configuration (an SST link), not in code.

| Concern | Auth0 FGA (deployed stages) | OpenFGA in Docker (local and e2e) |
| --- | --- | --- |
| Client | `new OpenFgaClient({ apiUrl, storeId, authorizationModelId?, credentials })` | the same, with no `credentials` (or an `ApiToken` if we turn preshared keys on) |
| Auth | `CredentialsMethod.ClientCredentials`: `apiTokenIssuer: "auth.fga.dev"`, `apiAudience: "https://api.eu1.fga.dev/"`, `clientId`, `clientSecret` ([SDK setup][a0-sdk], [API keys][a0-keys]) | `authn.method` defaults to `none`. `preshared` is optional, and the SDK sends it as `CredentialsMethod.ApiToken` ([config schema][schema], [SDK README][sdk]) |
| URL | `https://api.eu1.fga.dev` for the EU locality ([API keys][a0-keys]) | `http://localhost:8080` (HTTP, gRPC on 8081) ([Docker setup][docker]) |
| Stores | made in the dashboard, with clients **per store** ([credentials][a0-creds]). There is no account-level management API ([Auth0 support][a0-tf]) | made by the API, `createStore` / `listStores({ name })` / `deleteStore`, with no auth ([SDK README][sdk], [proto][proto]) |
| Model | `writeAuthorizationModel`, rate-limited to **10 a minute per store** ([plans][a0-plans]) | `writeAuthorizationModel`, no rate limit |
| Consistency | two caches of 10 s TTL each: a stale result "might be returned for up to 20 seconds". `HIGHER_CONSISTENCY` skips the cache but can still meet replication lag ([eventual consistency][a0-ec]) | the cache is **off by default**, so every query is strongly consistent whatever the mode ([consistency][ofga-cons], [schema][schema]) |
| ListObjects | at most **10,000** results or **3 s**, whichever comes first ([Auth0 FGA ListObjects reference][a0-lo]) | `listObjectsMaxResults` **1000**, `listObjectsDeadline` **3s** by default, both configurable ([schema][schema]) |
| Contextual tuples | max 100 per request (the API's `ContextualTupleKeys.tuple_keys` `max_items = 100`) | the same 100, from the same proto ([proto][proto]) |
| Tuples per Write | **40** ([plans][a0-plans]) | `maxTuplesPerWrite` **100** by default, configurable ([schema][schema]) |
| Model size | 400 KB ([plans][a0-plans]) | 256 KB by default (`maxAuthorizationModelSizeInBytes`) ([schema][schema]) |
| Rate limits | per store. The free trial allows Check 20/s and ListObjects **10 a minute**. Enterprise allows Check 500/s and ListObjects 20/s ([plans][a0-plans]) | none |

So the code path is the same. The `Fga` link carries `apiUrl`, `storeId`, an optional `modelId`, and either client credentials or nothing. The one factory that builds the `OpenFgaClient` adds `credentials` only when the link has them.

## Running OpenFGA in Docker

- **Image**: `openfga/openfga`. Its command is `run`, and it serves HTTP on 8080, gRPC on 8081 and the playground on 3000 ([Docker setup][docker]). The playground is off by default, deprecated, and runs only with `authn` `none` ([schema][schema]). **Don't publish port 3000**, because the local Novu's API already uses it (`packages/inbox/compose.yaml`).
- **Datastore**: `datastore.engine` defaults to `memory`. It also accepts `postgres`, `mysql` and `sqlite` ([schema][schema]). Postgres needs a one-off `migrate` command first, with the same `OPENFGA_DATASTORE_ENGINE` / `OPENFGA_DATASTORE_URI`. OpenFGA's own `docker-compose.yaml` runs that as a `migrate` service, and `openfga` waits on `service_completed_successfully` ([openfga compose][ofga-compose]).
- **Health**: the image has a `HEALTHCHECK` that runs `/usr/local/bin/grpc_health_probe -addr=:8081` ([Dockerfile][dockerfile]), so `docker compose up --wait` works as it does for Postgres and Novu. The HTTP gateway also serves `GET /healthz` (`run.go` registers `WithHealthzEndpoint`) ([run.go][run]).
- **Environment variables**: every setting is `OPENFGA_` plus the config path in upper case, for example `OPENFGA_LIST_OBJECTS_MAX_RESULTS` or `OPENFGA_MAX_TUPLES_PER_WRITE` ([schema][schema]).

### How it fits this repo

The repo already runs two Compose projects through Node scripts: `packages/db/compose.yaml` (Postgres 17 on 5433, `npm run db:up`) and `packages/inbox/compose.yaml` (Novu, `npm run novu:dev`, which writes `.novu-keys.json` before `sst dev` and e2e start). OpenFGA fits the Novu pattern (ADR 0022) closely:

1. **One container per machine, with a store each for `dev` and `e2e`**, just as Novu has an organisation each. Store IDs are ULIDs the server chooses, so a setup script finds each store by name (`listStores({ name })` matches the name exactly ([proto][proto])) or creates it. It then writes the model and records each store's ID and model ID in a gitignored keys file. `sst dev`'s local `Fga` link and e2e's stub links read that file, as `infra/local-novu.ts` and `packages/e2e/stub/novu.ts` read Novu's.
2. **Datastore: Postgres in the existing `poc` container is the better choice**. It needs an `openfga` database and role, and an `openfga migrate` step. With it, dev tuples survive a container restart, and setup stays idempotent and quick. The `memory` engine needs no migrate and no database, but it loses every store on restart, so the keys file goes stale until the setup is run again. The setup could detect that (`getStore` 404s) and remake the stores. Memory is acceptable but more fragile, because `sst dev` reads the store ID only when it starts. Either way, OpenFGA's Compose file can join the `poc` project or stay its own (`poc-fga`). It needs Postgres to be up first if it uses Postgres.
3. **Match Auth0 FGA's limits locally**, so a test that passes locally doesn't fail on a stage. Set `OPENFGA_MAX_TUPLES_PER_WRITE=40` and `OPENFGA_MAX_AUTHORIZATION_MODEL_SIZE_IN_BYTES=409600`. `OPENFGA_LIST_OBJECTS_MAX_RESULTS=10000` matches the cap, but locally nothing reproduces Auth0's ListObjects rate limit (10 a minute on the free trial) or its caching. Leave `OPENFGA_CHECK_QUERY_CACHE_ENABLED` off: local runs are then always strongly consistent, which hides the stale reads a stage can show (see [Consistency](#consistency)).
4. **`npm test` needs no OpenFGA**, just as it needs no Novu. Tests fake the check seam in-process. The model itself can be unit-tested without a server: `fga model test --tests "*.fga.yaml"` runs "in a built-in OpenFGA instance (you do not need a separate server)" when the test file names a model ([CLI README][cli]). That needs the `fga` CLI binary, a Go tool, not an npm package.

## Store and model at startup

- **The model is one `.fga` DSL file**, turned into the JSON the API takes by `@openfga/syntax-transformer`'s `transformer.transformDSLToJSONObject(dsl)` ([language README][lang]). It is then written with `client.writeAuthorizationModel(json)`, which returns `authorization_model_id` ([SDK README][sdk]). The same file and code serve every target, and modular models (`fga.mod`) are supported too ([language README][lang]).
- **Locally and in e2e**, a setup script (like `novu:dev`) creates or finds the store and writes the model. Writing a model always makes a new model ID, so the script either compares the DSL with the latest model (`readLatestAuthorizationModel`) and writes only on change, or simply writes every time, since locally nothing limits the rate.
- **On deployed stages**, the store exists already, made in the dashboard with its own clients ([credentials][a0-creds]). The model is written by a deploy step, much as the migrator runs (ADR 0012), and only when it changes, because of the limit of 10 writes a minute per store ([plans][a0-plans]). The deploy client needs a permission set that may write models. Pinning `authorizationModelId` in the link is optional. If a request omits it, "the latest authorization model ID is used" ([proto][proto]). Pinning it lowers latency ([SDK setup][a0-sdk]) and lets a model change follow expand and contract alongside the code (as ADR 0012 does for migrations). Not pinning it means every server switches to a new model the moment it is written.
- **Credentials**: Auth0 FGA's issuer is `auth.fga.dev`. The legacy `fga.us.auth0.com` was deprecated on 2025-04-30 and shut off on 2026-04-15 ([issuer notice][a0-issuer]).

## Resetting between e2e runs

e2e's servers start **before** Playwright's `globalSetup` (see `packages/e2e/README.md`), so the store ID they get must already be known when they start. Two ways fit this:

- **A fixed `e2e` store, emptied and reseeded in `globalSetup`** (recommended, like the e2e Postgres databases). The store ID stays the same, so reused servers stay valid. `globalSetup` writes the model, reads every tuple (`read({})`, paginated), deletes them, and writes the seed's tuples. Both writes go in chunks of at most 40, because Auth0's limit applies even though OpenFGA's own limit is 100. `@openfga/sdk`'s `write` has `transaction.maxPerChunk` for this (default 1, with 10 requests in parallel) ([SDK typings][sdk-d]). If the servers don't pin a model ID, a newly written model applies at once.
- **A new store each run**, made before Playwright starts (in `npm run e2e`'s script, as `novu:dev` is now). It is the cleanest slate, but a reused server keeps the old store's ID, so the suite must refuse to reuse servers, or accept that stale ones fail.

Tests that change ownership, as `invite.spec.ts` and `block.spec.ts` change the fake directory today, should use their own Users, because the store is shared by every test in the run. A test can also give a one-off relationship as **contextual tuples** (at most 100 per request ([proto][proto])) rather than writing it. Contextual tuples aren't stored and need nothing reset. The CLI's remote test runner mentions a limit of 20 ([CLI README][cli]), but that is the cap on **assertions'** contextual tuples, not on Check's (`max_items = 20` on assertions in [proto][proto]).

## Consistency

- **Locally**, OpenFGA's cache is off (`checkQueryCache.enabled: false`), so "every query is strongly consistent, whatever mode you pass" ([consistency][ofga-cons], [schema][schema]). e2e will never see a stale Check.
- **On Auth0 FGA**, `MINIMIZE_LATENCY`, the default, can serve a stale result for up to 20 s after a write. `HIGHER_CONSISTENCY` skips the cache but not replication lag ([eventual consistency][a0-ec]). The SDK accepts `{ consistency: ConsistencyPreference.HigherConsistency }` on `check`, `batchCheck`, `listObjects` and `listUsers` ([SDK typings][sdk-d]; the enum values are `MINIMIZE_LATENCY` and `HIGHER_CONSISTENCY`, defined in `openfga_service_consistency.proto` ([consistency proto][cons-proto])).
- **Consequence for the spec**: a page that reads right after its own write (making a record and then opening it, or an Event's subscriber writing a tuple and then a Nudge reloading the list) should pass `HIGHER_CONSISTENCY`. Otherwise it works locally and in e2e but flickers on a stage. To make e2e catch this, run OpenFGA with `OPENFGA_CHECK_QUERY_CACHE_ENABLED=true`, whose default TTL is 10 s ([schema][schema]). Its cache, though, differs from Auth0's two-level one.

## ListObjects and list filtering

- Auth0 FGA's ListObjects returns at most 10,000 objects within 3 s ([reference][a0-lo]). Its free-trial rate limit is 10 a minute per store, and Enterprise allows 20/s ([plans][a0-plans]). So **ListObjects on every list page would exhaust the free trial almost at once**. Locally nothing limits the rate, so dev and e2e won't show this.
- Auth0's "search with permissions" guide gives four patterns: search then BatchCheck (small result sets), ListObjects then search (around 1,000 accessible objects or fewer), the Permissions Index (an Auth0 FGA-only feature, which OpenFGA has no equivalent of), or a local index built from the Changes API ([search with permissions][a0-search], [Auth0 FGA vs OpenFGA][vs]). Anything built on the Permissions Index can't run against local OpenFGA. This bears on the map's "cost of checking on every request" question.
- `batchCheck` in `@openfga/sdk` sends batches of up to 50 by default (`maxBatchSize`), and results come back out of order, keyed by `correlationId` ([SDK README][sdk], [SDK typings][sdk-d]).

## What still needs a decision

- Postgres or the memory engine for local OpenFGA (Postgres recommended above).
- A fixed e2e store reset in `globalSetup`, or a new store each run (fixed recommended).
- Whether servers pin `authorizationModelId`, and therefore whether model changes follow expand and contract. This could be an ADR.
- Where `HIGHER_CONSISTENCY` is required, and whether e2e turns the check cache on to catch missing ones.
- How lists filter, given ListObjects' rate limits on Auth0 FGA, and that the Permissions Index has no local equivalent.
- Auth0 FGA's plan. The free trial's 10 stores, 50,000 tuples and 100 monthly active users per store ([plans][a0-plans]) bound how many deployed stages can each have a store.

## Sources

- [vs]: https://docs.fga.dev/openfga-vs-auth0-fga (Auth0 FGA vs OpenFGA)
- [a0-sdk]: https://docs.fga.dev/integration/setup-sdk-client (Auth0 FGA, setting up the SDK client)
- [a0-keys]: https://docs.fga.dev/integration/getting-your-api-keys (Auth0 FGA, API URL and audience per region)
- [a0-creds]: https://docs.fga.dev/intro/credentials (Auth0 FGA, clients per store)
- [a0-tf]: https://support.auth0.com/center/s/article/Managing-Auth0-FGA-Infrastructure-with-the-OpenFGA-Terraform-Provider (Auth0 support: the API is per store, with no account-level management API)
- [a0-plans]: https://docs.fga.dev/subscription-plans (Auth0 FGA limits and rate limits)
- [a0-ec]: https://docs.fga.dev/writing-data/advanced/eventual-consistency (Auth0 FGA caches and replication lag)
- [a0-lo]: https://docs.fga.dev/api/service/relationship-queries/list-objects.md (Auth0 FGA ListObjects reference)
- [a0-search]: https://docs.fga.dev/integration/advanced/search-with-permissions.md (Auth0 FGA, search with permissions)
- [a0-issuer]: https://docs.fga.dev/notices/token-issuer-migration.md (token issuer migration)
- [docker]: https://openfga.dev/docs/getting-started/setup-openfga/docker (OpenFGA, running in Docker)
- [ofga-cons]: https://openfga.dev/docs/interacting/consistency (OpenFGA consistency modes)
- [schema]: https://github.com/openfga/openfga/blob/main/.config-schema.json (OpenFGA server configuration, defaults and environment variables)
- [ofga-compose]: https://github.com/openfga/openfga/blob/main/docker-compose.yaml
- [dockerfile]: https://github.com/openfga/openfga/blob/main/Dockerfile
- [run]: https://github.com/openfga/openfga/blob/main/cmd/run/run.go
- [proto]: https://github.com/openfga/api/blob/main/openfga/v1/openfga_service.proto and https://github.com/openfga/api/blob/main/openfga/v1/openfga.proto (the API: contextual tuple limits, ListStores `name`, the latest model by default)
- [cons-proto]: https://github.com/openfga/api/blob/main/openfga/v1/openfga_service_consistency.proto
- [sdk]: https://github.com/openfga/js-sdk/blob/main/README.md (`@openfga/sdk`)
- [sdk-d]: `@openfga/sdk` 0.9.8's `dist/client.d.ts` and `dist/apiModel.d.ts` (from `npm pack @openfga/sdk@0.9.8`)
- [lang]: https://github.com/openfga/language/blob/main/pkg/js/README.md (`@openfga/syntax-transformer`)
- [cli]: https://github.com/openfga/cli/blob/main/README.md (`fga model test`, `fga store import`)

[vs]: https://docs.fga.dev/openfga-vs-auth0-fga
[a0-sdk]: https://docs.fga.dev/integration/setup-sdk-client
[a0-keys]: https://docs.fga.dev/integration/getting-your-api-keys
[a0-creds]: https://docs.fga.dev/intro/credentials
[a0-tf]: https://support.auth0.com/center/s/article/Managing-Auth0-FGA-Infrastructure-with-the-OpenFGA-Terraform-Provider
[a0-plans]: https://docs.fga.dev/subscription-plans
[a0-ec]: https://docs.fga.dev/writing-data/advanced/eventual-consistency
[a0-lo]: https://docs.fga.dev/api/service/relationship-queries/list-objects.md
[a0-search]: https://docs.fga.dev/integration/advanced/search-with-permissions.md
[a0-issuer]: https://docs.fga.dev/notices/token-issuer-migration.md
[docker]: https://openfga.dev/docs/getting-started/setup-openfga/docker
[ofga-cons]: https://openfga.dev/docs/interacting/consistency
[schema]: https://github.com/openfga/openfga/blob/main/.config-schema.json
[ofga-compose]: https://github.com/openfga/openfga/blob/main/docker-compose.yaml
[dockerfile]: https://github.com/openfga/openfga/blob/main/Dockerfile
[run]: https://github.com/openfga/openfga/blob/main/cmd/run/run.go
[proto]: https://github.com/openfga/api/blob/main/openfga/v1/openfga_service.proto
[cons-proto]: https://github.com/openfga/api/blob/main/openfga/v1/openfga_service_consistency.proto
[sdk]: https://github.com/openfga/js-sdk/blob/main/README.md
[sdk-d]: https://www.npmjs.com/package/@openfga/sdk/v/0.9.8
[lang]: https://github.com/openfga/language/blob/main/pkg/js/README.md
[cli]: https://github.com/openfga/cli/blob/main/README.md
