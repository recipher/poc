# Local OpenFGA keeps its tuples in the local Postgres, in fixed stores, with its check cache on

Personal stages, Isolation and e2e use OpenFGA in Docker ([0039](./0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md)). Its tuples mirror rows in the local App databases ([0034](./0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)). e2e's servers start before its global setup ([0022](./0022-local-dev-and-e2e-run-novu-in-docker.md)). And Auth0 FGA's reads can be about 20 s stale. So **OpenFGA keeps its data in the local Postgres container, in fixed `dev` and `e2e` stores found by name, with its check cache turned on. The local seed drains the tuple outbox straight away. A developer's Administrators come from `.env`.**

**Postgres, not memory.** OpenFGA's datastore is an `openfga` database in the existing `postgres:17` container, run from a compose file in `@poc/fga` (`openfga migrate`, then `openfga run`). Tuples outlive a Docker restart, as the rows they mirror do, and `db:down -- -v` wipes both together.

**Fixed stores, found by name.** `fga:dev` runs in `predev` and from `npm run e2e`, and running it again changes nothing. It:

1. finds the `dev` and `e2e` stores by name, or creates them;
2. writes the model if it changed;
3. writes the fixed tuples;
4. makes Administrators of the emails in `.env`'s `POC_ADMINISTRATORS`, and removes any Administrator no longer listed (the `dev` store only, and only where `POC_ADMINISTRATORS` is set, even if empty: a checkout without it, such as a second worktree, leaves the Administrators alone);
5. writes the store ids and model id to a gitignored `.fga-keys.json`.

`sst dev`, and through it Isolation's `sst shell`, builds the `Fga` link from that file. Without the file, it stops, saying to run `npm run fga:dev`. Holidays' own `sst.config.ts` reads the same file at the repo root, so in Shell mode it asks the Shell's `dev` store.

**e2e clears its store on each run, then rebuilds it.** `globalSetup`:

1. Reads every tuple in `e2e` and deletes them, 40 at a time;
2. rewrites the fixed tuples, and `alice` as the one Administrator;
3. recreates the App databases.

Holidays' e2e does the same in a `holidays-e2e` store of its own, in the same container, through the vendored `@poc/fga`.

**The local seed drains the tuple outbox at once.** `db:migrate`, `db:seed` and e2e's `recreateDatabase` drain it into their database's store, so a fresh database's Owners can see their records without an edit. The Event outbox still waits for the next write. `npm test`'s template databases fill the tuple outbox but never drain it. Unit tests use `@poc/fga/testing`, which fakes both the Check ([0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)) and the writer, recording the tuples a drain leaves.

**The check cache is on**, at OpenFGA's default 10 s, for every store, since it's a server setting. So e2e meets stale reads as `qa` does: a read that needed `HIGHER_CONSISTENCY` but didn't ask for it fails there, not only on a deployed stage.

## Considered Options

- **OpenFGA in memory**: no database to migrate, but every Docker restart would empty the stores while the rows they mirror survived. Nothing would put the tuples back until each record changed.
- **A new e2e store each run**: no clearing, but the servers, already started, would still ask the old one.
- **The check cache off**: always fresh, so specs never wait. But missing `HIGHER_CONSISTENCY` would only show on `qa`.
- **The first-Administrator script by hand for the `dev` store**, as on deployed stages: one fewer setting, but every fresh volume would need it again, and a new developer couldn't Impersonate until they'd run it.
- **`@poc/stub` faking FGA for Holidays' e2e**: cheaper, but it would leave untested the access an External App's e2e is there to check ([0029](./0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)).

## Consequences

- `npm run dev`, `npm run e2e` and Holidays' `npm run e2e` need the OpenFGA container as well as Postgres.
- A spec asserting that a User has lost access waits out the 10 s cache. So does a developer checking the same by hand.
- After `-v`, `fga:dev` makes new stores with new ids. Rerun it, then restart `sst dev`. Isolation needs `sst dev` to have deployed since.
- The dev seed gains one Account Owner of two Accounts, so a filtered list can be tried by hand. `.env.example` suggests one seeded User of each kind for `POC_IMPERSONATE`.
- The stub issues `alice`'s roles claim alongside her FGA tuple; the roles' retirement is [#317](https://github.com/recipher/poc/issues/317)'s step B.
