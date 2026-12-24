# `qa` and production use Auth0 FGA, made by hand; everything else runs OpenFGA locally; the deploy writes the model

FGA answers what every **User** may see and do ([0033](./0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)). Auth0 FGA stores and their API clients can be made only in its dashboard, so neither SST nor any API can create them. Each Free Trial account allows at most 10 stores, and MAU and rate limits count per store. So **`qa` and production each get one Auth0 FGA store in the EU, made by hand. Personal stages, Isolation and e2e use OpenFGA in Docker on the developer's machine. Every deploy of a stage with FGA writes the model itself.** This follows the split [0022](./0022-local-dev-and-e2e-run-novu-in-docker.md) made for Novu.

**Which FGA each stage uses:**

| Stage                                       | FGA                                                                               |
| ------------------------------------------- | --------------------------------------------------------------------------------- |
| `qa`                                        | its own Auth0 FGA store, on the Free Trial                                        |
| production                                  | its own Auth0 FGA store, on Enterprise, made when production gets a Shell         |
| personal stages (`sst dev`), Isolation, e2e | the local OpenFGA in Docker                                                       |
| other deployed stages                       | none: they have no Shell and no Auth0, so their packages refuse every page anyway |

**The EU jurisdiction**, `https://api.eu1.fga.dev` (token issuer `auth.fga.dev`), runs in AWS `eu-west-1` and `eu-central-1`, not in `eu-west-2` with the rest. Tuples hold Users' lowercased emails, which stay in the EU, as Novu Cloud's data does. Only the Private Cloud add-on offers London.

**`qa` stays on the Free Trial**: 100 MAU, 50k tuples, 10 ListObjects a minute and 20 Checks a second, with no SLA. [0035](./0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)'s cache keeps ListObjects within the limit. **Production needs Enterprise** before it gets FGA, which means before it gets a Shell.

**Each store has four clients, each with the narrowest permission it needs:**

- **`deploy`** writes the model and the fixed tuples. It's used only on the deploying machine, and by the hand-run scripts (the first Administrator and the reconcile, [0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)).
- **`writer`** writes and deletes tuples. It's used by Worker's, Account's and Access's drains, sweeps and receivers.
- **`reader`** reads and queries. It's used by the Shell's and every App's checks and ListObjects.
- **`holidays`** reads and queries, for Holidays alone ([0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), so it can be revoked or rotated without touching the platform.

Whoever sets the stage up makes the store and the clients in the dashboard.

**Settings arrive as SST secrets and an `Fga` link.** The store id and each platform client's id and secret are `sst.Secret`s: `FgaStoreId`, `FgaDeployClientId`, `FgaDeployClientSecret`, `FgaWriterClientId`, `FgaWriterClientSecret`, `FgaReaderClientId` and `FgaReaderClientSecret`. They're set on `qa` and production only, through `npm run secrets:set -- --stage <stage>`. `scripts/set-secrets.sh`, `.env.example` and the secrets table in `docs/development/secrets-and-infra.md` list them alongside Novu's. The API URL and issuer are constants in `infra/fga.ts`. That file builds the `Fga` link (API URL, issuer, store id, model id and credentials) and gives the writer's credentials to Worker, Account and Access and the reader's to everyone else. The platform publishes the store id, API URL, issuer and model id under `/poc/<stage>/platform/fga/…` for Holidays. Holidays' client id and secret are secrets in its own SST app, set by its own `npm run secrets:set`.

**Under `sst dev` no FGA secret is read.** The `Fga` link points at the local OpenFGA, with settings read from a gitignored file written before `sst dev` starts, as Novu's keys are.

**Every deploy of a stage with FGA sets FGA up**, on the deploying machine and before anything that links `Fga`, as `setUpNovu` does for Novu. As the `deploy` client, it:

1. reads the model's DSL from `@poc/fga`;
2. compares it with the store's latest model, and writes a new version only if they differ;
3. writes the fixed tuples (`app:worker#account_app@app:account` and each `app`'s `platform`), which belong to no record;
4. hands the resulting model id to the `Fga` link and to SSM.

Models are immutable versions, so each deploy's servers are pinned to the model they were built with. Servers one deploy behind keep asking under the old id, which still exists. A model change therefore follows [0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)'s expand and contract: the tuples one deploy writes must still make sense under the previous model. If FGA refuses, the deploy fails at that step. `sst diff` doesn't run it.

## Considered Options

- **Personal stages sharing `qa`'s store**: nothing to run locally, but every developer's tuples would mix with `qa`'s and with each other's, and they would spend `qa`'s 10 ListObjects a minute. It is the same problem [0022](./0022-local-dev-and-e2e-run-novu-in-docker.md) avoided for Novu.
- **A store per personal stage**: each would be made by hand, out of a cap of 10, and the dashboard lists only the first 6.
- **OpenFGA deployed in AWS for personal stages**: another service to run and pay for, when Docker is already required.
- **One client per store for everything**: fewer secrets, but every App's server could rewrite the model and every reader could write tuples.
- **Writing the model by hand with `fga model write`**: every deploy would depend on someone remembering, and the model id would be copied into a secret by hand.
- **The `openfga` Terraform provider, or the community Pulumi bridge**: a second infrastructure tool, or a provider SST hasn't been shown to support, for one resource the SDK writes in a few lines.

## Consequences

- Setting up `qa` or production gains a manual step: one store and four clients in the dashboard, then their values in `.env.<stage>`. The runbook is in `docs/development/fga.md`, "A stage's FGA".
- A deploy needs FGA up, as it needs Novu up.
- Auth0's caches (reads up to about 20 s stale) are only on `qa` and production. Locally, OpenFGA's own check cache stands in for them ([0038](./0038-local-openfga-keeps-its-tuples-in-the-local-postgres-in-fixed-stores-with-its-check-cache-on.md)).
- Production's FGA waits on buying Enterprise.
- Holidays needs its own `holidays` client's credentials on every stage that has FGA.
