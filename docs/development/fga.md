# FGA

FGA decides what a User may see and do ([ADR 0033](../adr/0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)). How it's asked and written, its local OpenFGA and its `fga:*` scripts are in [`@poc/fga`'s README](../../packages/fga/README.md); which server gets which link is in `infra/fga.ts`. `qa` and production use Auth0 FGA ([ADR 0039](../adr/0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md), [A stage's FGA](#a-stages-fga)); every other deployed stage has none, so its gated Apps answer 503, and a stage that gets FGA later needs the reconcile ([Repairing drift](#repairing-drift)).

## The local OpenFGA

`npm run dev`, Isolation and e2e use OpenFGA in Docker, set up by `npm run fga:dev` (which `npm run dev` and `npm run e2e` run first) and kept in the local Postgres.

- **Your Administrators come from `.env`**: list the emails, comma-separated, in `POC_ADMINISTRATORS` (see `.env.example`), and rerun `npm run fga:dev`. To remove them all, leave it empty: a checkout without the setting at all (a second worktree with no `.env`, running `npm run e2e`) shares the `dev` store and leaves its Administrators alone.
- **`sst dev` stops without `.fga-keys.json`**, and says to run `npm run fga:dev`. So do `db:migrate` and `db:seed`, which drain Worker's and Account's tuples to the `dev` store.
- **After `npm run db:down -- -v`** the stores come back with new ids: rerun `npm run fga:dev`, then restart `sst dev`.
- **`npm test` needs no OpenFGA.**

## A stage's FGA

`qa` has its own Auth0 FGA store, on the Free Trial. Production uses one on Enterprise, made the same way when production gets a Shell. Each is in the EU jurisdiction (API `https://api.eu1.fga.dev`, token issuer `auth.fga.dev`, constants in `infra/fga.ts`). Neither SST nor any API can make a store or its clients, so whoever sets the stage up makes them by hand, once:

1. **The store.** In Auth0 FGA's dashboard (`https://dashboard.fga.dev`), signed in to the account in the EU jurisdiction, create a store named after the stage (`qa`). Copy its store id from its Settings.
2. **Eleven clients**, in the store's Settings, under Authorized Clients, each with the narrowest permissions it needs. Copy each client's id and secret as it's made: the secret is shown once.

   | Client            | Permissions                                                    | Used by                                                                                                                                |
   | ----------------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
   | `deploy`          | Read and query; write and delete tuples; read and write models | the deploying machine, and the hand-run scripts                                                                                        |
   | `writer`          | write and delete tuples                                        | Worker's, Account's and Access's drains, sweeps and receivers                                                                          |
   | `reader`          | Read and query                                                 | the Shell's and every App's checks and ListObjects                                                                                     |
   | `inbox`           | Read and query                                                 | `InboxSubscriber`'s ListUsers alone (ADRs 0072, 0116)                                                                                  |
   | `gateway`         | Read and query                                                 | the MCP gateway's check alone (ADR 0101), only on a stage with the gateway (`qa`)                                                      |
   | `holidays`        | Read and query                                                 | Holidays alone: a secret in its own SST app, set by its own setup                                                                      |
   | `entities`        | Read and query                                                 | Entities alone: a secret in its own SST app, set by its own setup                                                                      |
   | `entities-writer` | write and delete tuples                                        | Entities alone, for its Operations teams' and Payroll providers' members (ADR 0109): a secret in its own SST app, set by its own setup |
   | `time`            | Read and query                                                 | Time alone: a secret in its own SST app, set by its own setup                                                                          |
   | `track`           | Read and query                                                 | Track alone: a secret in its own SST app, set by its own setup                                                                         |
   | `files`           | Read and query                                                 | Files alone: a secret in its own SST app, set by its own setup                                                                         |

3. **The secrets.** Put the store id and the `deploy`, `writer`, `reader` and `inbox` clients' ids and secrets, and on a stage with the MCP gateway the `gateway` client's, in `.env.<stage>` (`FGA_STORE_ID`, `FGA_DEPLOY_CLIENT_ID`, …: see `.env.example` and [Secrets](secrets-and-infra.md#secrets)), and set them with `npm run secrets:set -- --stage <stage>`. Give the `holidays` client's to Holidays, as its `FgaHolidaysClientId` and `FgaHolidaysClientSecret` secrets, the `entities` client's to Entities, as its `FgaEntitiesClientId` and `FgaEntitiesClientSecret` secrets, the `entities-writer` client's to Entities too, as its `FgaEntitiesWriterClientId` and `FgaEntitiesWriterClientSecret` secrets, the `time` client's to Time, as its `FgaTimeClientId` and `FgaTimeClientSecret` secrets, the `track` client's to Track, as its `FgaTrackClientId` and `FgaTrackClientSecret` secrets, and the `files` client's to Files, as its `FgaFilesClientId` and `FgaFilesClientSecret` secrets ([An External App's FGA](../external-apps.md#fga)).
4. **Deploy.** Every deploy of a stage with FGA sets its store up, on the deploying machine, as the `deploy` client, before anything that links `Fga`: it writes the model (`packages/fga/model/model.fga`) only if its meaning changed, writes the fixed tuples (`fixedTuples` in `packages/fga/src/model.ts`), and pins the model id in every link a server asks or writes through. If FGA refuses, the deploy fails there; `sst diff` doesn't run it, using the model id the last deploy published. The platform then publishes the store's API URL, issuer, store id and model id under `/poc/<stage>/platform/fga/…` (`api-url`, `issuer`, `store-id`, `model-id`: `platformFgaParameters(stage)` in `@poc/auth/infra`) for the External Apps. A model change follows expand and contract ([ADR 0012](../adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)): servers one deploy behind still ask under the old model's id.
5. **The first Administrators.** Straight after the stage's first deploy with FGA, make its first Administrators, by the email each signs in with:

   ```sh
   npm run fga:administrator -- --stage qa ada@example.com bob@example.com
   ```

   It runs itself through `sst shell --stage <stage>`, as the `deploy` client (the `FgaDeploy` link, which no App links), and writes `platform:poc#administrator@user:<email>` for each, lowercasing the email. It refuses them all if any has `#` or `:`, and running it again changes nothing. It only grants: an Administrator removes another in Access. Local stores get their Administrators from `POC_ADMINISTRATORS` instead.

### Repairing drift

Worker and Account keep their records' tuples in line as they write ([ADR 0034](../adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)), so FGA drifts from their databases only through a hand edit, a bug, or a deploy that changes which tuples a record has: until it ends, a server one deploy behind can drain a change and leave a tuple it doesn't know of, such as a `coverage` link to the Country a Worker has left, or leave out one that the deploy adds, such as a new Payroll manager's for Files. When it has, and no such server is left, run the reconcile against the stage. Nothing schedules it.

1. Open a tunnel to each of Worker's and Account's clusters, on two local ports, as in [Reaching a deployed cluster](databases.md#reaching-a-deployed-cluster) (steps 1 to 4, with `SST_RESOURCE_WorkerDatabase` and `SST_RESOURCE_AccountDatabase`), and leave them running.
2. Run it, giving each tunnel's local port:

   ```sh
   npm run fga:reconcile -- --stage qa --worker-port 15432 --account-port 15433
   ```

It runs itself through `sst shell --stage <stage>`, as the `deploy` client (the `FgaDeploy` link), and connects to each database as `<app>_app` through its tunnel (TLS, unverified, as `sslmode=require`). For each of Worker and Account it enqueues every record again, Archived ones included, in the App's tuple outbox and drains it, so every record's tuples and its Owner's `app:<type>#member` are written as its row says now. It Reads each record's `coverage` links ([ADR 0123](../adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)), a request a record, and deletes those to a Country or Region its row doesn't give, through the outbox too. Then it Reads the `app:worker` and `app:account` member tuples and deletes those of Users who own nothing of that type, as the owning App's database says, under the same lock per email as the drains. It prints how many records it wrote, and how many memberships and links it removed. Running it again changes nothing. It doesn't touch Administrators, or the tuples of a record deleted from the database. Nor does it cover Entities, whose own outbox writes its teams' links and members' tuples: [its README](../../external/entities/README.md#fga-tuples) says how to reconcile them.

### Taking a tuple out by hand

Deploying a commit without a fixed tuple, or without one of the memberships an App's `grants` keep, leaves those tuples in the store: every deploy writes and none deletes. Nor does a reconcile from that commit, which no longer knows the relation. So after deploying it, delete them as the stage's `deploy` client: in Auth0 FGA's dashboard, under Tuple Management, or with the `fga` CLI (`fga tuple read --object app:files`, then `fga tuple delete <user> <relation> <object>` for each). Deleted before that deploy, a fixed tuple comes back with the next one.
