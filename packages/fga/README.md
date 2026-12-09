# @poc/fga

Fine-grained authorization: what a User may see and do, which FGA alone decides ([ADR 0033](../../docs/adr/0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)). Auth0 FGA on `qa` and production, OpenFGA in Docker locally ([ADR 0038](../../docs/adr/0038-local-openfga-keeps-its-tuples-in-the-local-postgres-in-fixed-stores-with-its-check-cache-on.md)). For now it holds the model and runs the local OpenFGA: nothing in the platform asks FGA yet.

## The model

`model/model.fga` is the model's DSL, as ADR 0033 gives it: `user`, `platform`, `app`, `account` and `worker`, with every permission a relation (`can_view`, `can_edit`, `can_archive`, …) for an App to Check. A User is `user:<lowercased email>`; every record and gated App links to the one `platform:poc`, which holds the Administrators.

`model/model.fga.yaml` holds its scenarios, one for each kind of User: an Administrator, an Account Owner with Workers and one with none, a Worker (and one with no Account), a User who is both, and a User who Owns nothing, and the rule that whoever may view an Account may view every one of its Workers. `npm test` runs them with `fga model test` (`npm run test:model`), in Docker through the `openfga/cli` image, so it needs Docker as the rest of `npm test` does. They're the only tests that evaluate the model.

To change the model, change both, and keep the change backwards-compatible with the code one deploy behind (expand, then contract).

## Exports

- **`@poc/fga/keys`**: the local keys file, `.fga-keys.json` at the repo root, which `fga:dev` writes: `keysFileName`, `FgaKeys` (`{ apiUrl, stores: { dev, e2e } }`, each store's `storeId` and `modelId`), `readKeys(file)`, `writeKeys(file, keys)`, `stores` and `localApiUrl` (`http://localhost:8089`). It imports nothing but `node:fs`.
- **`@poc/fga/local`**, for the `fga:*` scripts and e2e: the container (`up`, `down`), `dev()`, what `fga:dev` runs, `keysFile`, and `resetE2eStore(administrators)`, which e2e's global setup calls.

`src/model.ts` has the model's names: `platform`, `gatedApps` (Worker, Account, Access, Service and Holidays; Home, Inbox and Settings aren't in FGA), the `fixedTuples`, and `userObject(email)`, which lowercases the email and refuses one with `#` or `:`.

## The local OpenFGA

`compose.yaml` runs `openfga/openfga`, with its HTTP API on port 8089 and its check cache on at 10 s. Its data is the `openfga` database in `@poc/db`'s Postgres container, which it reaches through the host's port 5433, so `npm run db:down -- -v` wipes its tuples with the App databases. Running it, and what `fga:dev` does, is in [docs/development.md](../../docs/development.md#fga).

| Script     | Does                                                                      |
| ---------- | ------------------------------------------------------------------------- |
| `fga:dev`  | `fga:up`, sets the `dev` and `e2e` stores up, and writes `.fga-keys.json` |
| `fga:up`   | starts Postgres, migrates the `openfga` database, and starts OpenFGA      |
| `fga:down` | stops OpenFGA (`db:down` stops it too)                                    |

Setting a store up (`src/local/stores.ts`) goes through `StoreAdmin`, the few calls it needs of OpenFGA: `src/local/openfga.ts` gives it over OpenFGA's SDK, and its tests use one in memory. A store's model is written again only when its meaning changed: OpenFGA gives a type's relations back sorted, so the two are compared as sorted JSON, not as text. Writes and deletes go 40 tuples a request, ignoring a write that's there already and a delete that isn't.
