# @poc/fga

Fine-grained authorization: what a User may see and do, which FGA alone decides ([ADR 0033](../../docs/adr/0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)). Auth0 FGA on `qa` and production, OpenFGA in Docker locally ([ADR 0038](../../docs/adr/0038-local-openfga-keeps-its-tuples-in-the-local-postgres-in-fixed-stores-with-its-check-cache-on.md)). It holds the model, runs the local OpenFGA, and is the one place that asks FGA ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): Access asks it first, and every package before starting an Impersonation. Holidays vendors it, to ask FGA itself.

## The model

`model/model.fga` is the model's DSL, as ADR 0033 gives it: `user`, `platform`, `app`, `account` and `worker`, with every permission a relation (`can_view`, `can_edit`, `can_archive`, …) for an App to Check. A User is `user:<lowercased email>`; every record and gated App links to the one `platform:poc`, which holds the Administrators.

`model/model.fga.yaml` holds its scenarios, one for each kind of User: an Administrator, an Account Owner with Workers and one with none, a Worker (and one with no Account), a User who is both, and a User who Owns nothing, and the rule that whoever may view an Account may view every one of its Workers. `npm test` runs them with `fga model test` (`npm run test:model`), in Docker through the `openfga/cli` image, so it needs Docker as the rest of `npm test` does. They're the only tests that evaluate the model.

To change the model, change both, and keep the change backwards-compatible with the code one deploy behind (expand, then contract).

## Exports

- **`@poc/fga`**, server-only: the asker.
  - `fgaAsker({ client, email, log? })` is an `Asker` bound to one User, the request's. Make one per request: it remembers its answers for the request, and nothing else is cached. It offers:
    - `check(object, relation, options?)`, one Check;
    - `can(object, relations, options?)`, one BatchCheck answering each relation by name (`{ can_view: true, can_edit: false }`), for a page's buttons; it refuses more than `maxChecks` (50) relations;
    - `visibleApps()`, one BatchCheck of `can_view` on `app:<slug>` for each gated App, answering the slugs the User may view.
  - **Consistency.** On a read, a "no" is asked again once with `HIGHER_CONSISTENCY` (a fresh write only turns a "no" into a "yes"). Pass `{ mutation: true }` for a check guarding a change: it's asked with `HIGHER_CONSISTENCY` from the start. `visibleApps()` never asks again: the sidebar accepts FGA's lag. A remembered answer is reused only where it stands: a mutation reuses only a consistent one.
  - **`FgaUnavailable`** is thrown when a request takes longer than `timeoutMs` (2 s) twice, fails twice, is throttled (no retry), or a BatchCheck answers one of its checks with an error. It's never a "no". Each is logged (`log`, `console.error` by default) with the call, the relations and the objects, never the email.
  - `fgaClient(link)` is OpenFGA's SDK client for an `FgaLink` (`{ apiUrl, storeId, modelId, credentials? }`, the `Fga` link's properties), pinned to its store and model, with the SDK's own retries off. `CheckClient` is the two calls the asker makes of it (`check`, `batchCheck`), the seam its tests script.
  - `administratorCheck(client, log?)` is `(email) => Promise<boolean>`: whether the User is `administrator` on `platform:poc`, asked with `HIGHER_CONSISTENCY`, with an asker of its own each time. Every package passes it to `@poc/auth` as `isAdministrator`, which asks it of the Session's own User before starting an Impersonation. It rejects with `FgaUnavailable`.
  - It re-exports `gatedApps`, `GatedApp`, `platform` and `userObject` from `src/model.ts`.
- **`@poc/fga/next.server`**, for a Next.js App (Access): `nextFga(client, { log? })`, given `fgaClient` of the App's `Fga` link, or `undefined` on a stage without one. Its `asker(email)` is an asker bound to the request's User (`getUser`'s email), memoised with React's `cache()`, so a request's server components share one asker and its answers. `cache()` memoises only during a render: in a route handler each call makes a new asker, so make one per request. Without a client, every question throws `FgaUnavailable` (never a "no"). `react` is a peer dependency.
- **`@poc/fga/testing`**: `fakeAsker(grants?, { unavailable? })`, an `Asker` for tests that answers from a table of the User's grants (`{ "app:worker": ["can_view"], "account:1": ["can_view", "can_edit"] }`), whatever the consistency. Set its `unavailable` to make every question throw `FgaUnavailable`. It refuses more than 50 relations in `can`, as the asker does. Unit tests never evaluate the model: `fga model test` covers it, and e2e runs real OpenFGA.
- **`@poc/fga/keys`**: the local keys file, `.fga-keys.json` at the repo root, which `fga:dev` writes: `keysFileName`, `FgaKeys` (`{ apiUrl, stores: { dev, e2e } }`, each store's `storeId` and `modelId`), `readKeys(file)`, `writeKeys(file, keys)`, `stores` and `localApiUrl` (`http://localhost:8089`). It imports nothing but `node:fs`.
- **`@poc/fga/deploy`**, for a stage with Auth0 FGA, as its `deploy` client ([ADR 0039](../../docs/adr/0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md)): `setUpFga(link, dsl?)`, which every deploy runs (`infra/fga.ts`) to write the model only if its meaning changed and then the fixed tuples, giving the model id to pin; `grantFgaAdministrators(link, emails)`; and `FgaDeployLink`, the `FgaDeploy` link's properties (`{ apiUrl, storeId, credentials }`). `src/deploy/administrator.ts` is the root's `npm run fga:administrator -- --stage <stage> <email>…`, which reruns itself inside `sst shell --stage <stage>` to read `FgaDeploy` (docs/development.md, "A stage's FGA").
- **`@poc/fga/local`**, for the `fga:*` scripts and e2e: the container (`up`, `down`), `dev()`, what `fga:dev` runs, `keysFile`, `resetE2eStore(administrators)`, which e2e's global setup calls, and `resetLocalStore(name, administrators)`, which sets up a store of the External App's own by name (Holidays' e2e's `holidays-e2e`), empties it and seeds it as `resetE2eStore` does, giving its ids.

`src/model.ts` has the model's names: `platform`, `gatedApps` (Worker, Account, Access, Service and Holidays; Home, Inbox and Settings aren't in FGA), the `fixedTuples`, and `userObject(email)`, which lowercases the email and refuses one with `#` or `:`.

## The local OpenFGA

`compose.yaml` runs `openfga/openfga`, with its HTTP API on port 8089 and its check cache on at 10 s. Its data is the `openfga` database in `@poc/db`'s Postgres container, which it reaches through the host's port 5433, so `npm run db:down -- -v` wipes its tuples with the App databases. Running it, and what `fga:dev` does, is in [docs/development.md](../../docs/development.md#fga).

Under `sst dev`, and so in Isolation, the `Fga` and `FgaWriter` links (`infra/fga.ts`) point at the `dev` store, from `.fga-keys.json` (infra's `localFga(root, store)`), with no credentials. Without the file, `sst dev` stops and says to run `npm run fga:dev`. `fgaLinks(app)` gives an App's: the Shell and every App link `Fga` (and Worker, Account and Access `FgaWriter`), for starting an Impersonation, and Access's gate asks it.

| Script     | Does                                                                      |
| ---------- | ------------------------------------------------------------------------- |
| `fga:dev`  | `fga:up`, sets the `dev` and `e2e` stores up, and writes `.fga-keys.json` |
| `fga:up`   | starts Postgres, migrates the `openfga` database, and starts OpenFGA      |
| `fga:down` | stops OpenFGA (`db:down` stops it too)                                    |

Setting a store up (`src/local/stores.ts`, shared with `@poc/fga/deploy`'s `setUpModel` and `grantAdministrators`) goes through `StoreAdmin`, the few calls it needs of OpenFGA: `src/local/openfga.ts` gives it over OpenFGA's SDK, with a client's credentials for Auth0 FGA, and its tests use one in memory. A store's model is written again only when its meaning changed: OpenFGA gives a type's relations back sorted, so the two are compared as sorted JSON, not as text. Writes and deletes go 40 tuples a request, ignoring a write that's there already and a delete that isn't.
