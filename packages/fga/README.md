# @poc/fga

Fine-grained authorization: what a User may see and do, which FGA alone decides ([ADR 0033](../../docs/adr/0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)). Auth0 FGA runs on `qa` and production ([ADR 0039](../../docs/adr/0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md)), OpenFGA in Docker locally ([ADR 0038](../../docs/adr/0038-local-openfga-keeps-its-tuples-in-the-local-postgres-in-fixed-stores-with-its-check-cache-on.md)). This package holds the model, runs the local OpenFGA, and is the one place that asks FGA ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)). This README is the home for FGA’s facts; entry points are in `package.json`’s `exports`.

## The model

`model/model.fga` is the model; `model/model.fga.yaml` holds its scenarios, run by `npm test` via `fga model test` in Docker (`openfga/cli`) — the only tests that evaluate the model. A User is `user:<lowercased email>` (`userObject` refuses `#` or `:`); every record and gated App links to `platform:poc`, which holds the Administrators. `src/model.ts` owns the lists of gated Apps, gated Unmigrated Applications and fixed tuples written with the model.

- **`can_use_tools` on an `app`** is what a tool endpoint asks ([`@poc/tools`](../tools/README.md#the-tool-gate)): `can_view` or `tool_user` (`user:*` only, for an App whose Tools answer Users who can’t view it, such as Holidays, [ADR 0093](../../docs/adr/0093-an-administrators-only-app-answers-every-user-through-a-relation-in-fga-and-a-lapsed-licence-deletes-the-conversations-that-carried-holidays.md)).
- **`can_use_external_agents` on `platform:poc`** is what the MCP gateway asks on every call ([ADR 0102](../../docs/adr/0102-a-connection-outlives-the-session-only-reads-and-is-kept-by-auth0.md)). Its `user:*` tuple isn’t in `fixedTuples`, because every deploy would write it back after it was removed; see [docs/development/external-agents.md](../../docs/development/external-agents.md#who-may-use-external-agents).
- **`can_exchange_files`** governs file exchange on an `operations_team`, `worker`, `account` or `payroll_provider` ([ADR 0109](../../docs/adr/0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md), [ADR 0111](../../docs/adr/0111-counterparties-exchange-files-by-a-permission-of-their-own-so-an-account-never-sees-its-workers-files.md)). It never follows from `can_view` (an Account Owner views their Workers, not their files, and an Administrator holds it only as a member, Owner or Payroll manager), so listing what a User may exchange uses `listHeld`, never `listViewable`’s `"all"` shortcut.
- **`shared_view` on an `app`** is what `viewers_of` passes on: `can_view` minus Operations team and Payroll provider members, so a Payroll provider member views Entities and not Track ([ADR 0110](../../docs/adr/0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md)). Nothing asks it directly.
- **`coverage`** is how HR and Account teams reach records by Country ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)): an object for each Country (`coverage:GB`) and each Region (`coverage:GB-SCT`). A record links to both of its own and a team to one, so make the links with `recordCoverage` and `teamCoverage`, never by hand. No Administrator holds `covered_by_hr` or `covered_by_account_team` for being one. `hr_team_member` and `account_team_member` on an `app` open the Apps those members use and, unlike `workforce_manager` and `hr_manager`, let nobody add a record there.
- **`can_manage_workers` and `can_approve_worker_time` on an `account`** are what `worker` reads of its Account, so name an Account role in those and never on `worker`. No Administrator holds either for being one, and nothing asks them directly.
- **Keep the model backwards-compatible** with the code one deploy behind (which still asks under the old model id): expand, then contract ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), and update both `model.fga` and `model.fga.yaml`.
- **A model is written again only when its meaning changed**: OpenFGA returns relations sorted, so comparison is done as sorted JSON, not text.

## Asking

- **One asker per request**, bound to `getUser`’s email (so the Impersonated User’s during an Impersonation). It memoises answers for the request. Next’s `asker(email)` uses React’s `cache()`, which only applies during a render: in a route handler, create one per request.
- **Consistency.** On a read, a “no” is retried once with `HIGHER_CONSISTENCY`, since a fresh write only turns “no” into “yes”. Checks guarding a mutation pass `{ mutation: true }` and ask consistently from the start, reusing only consistent remembered answers, so a former Owner can’t act while reads lag. `visibleApps()` and `checkEach()` never retry: the sidebar and Home accept FGA’s lag.
- **`FgaUnavailable` is never a “no”.** Thrown on timeout (2 s), two failures, throttling, a BatchCheck item error, or any question on a stage without FGA. Gates answer 503, never 403. Logs name the call, relations and objects, never the email.
- **A BatchCheck takes at most 50 questions** (`maxChecks`); `can`, `checkEach` and `fakeAsker` refuse more.
- **The gate** (`appGate`) goes last in a gated App’s root middleware, after `frameMiddleware`, so top-level loads still get the Bridge and single-fetch requests (`?_routes=`, which skip the root loader) are still gated. A “no” is 403 and FGA’s silence 503, each carrying root loader data for `@poc/frame`’s `useRootData`; `/auth/*` passes through. It is App-wide only: loaders and actions still check their record, and an unauthorised record is 404 (never 403) so existence isn’t leaked.
- **Lists** filter by ListObjects ([ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)): `"all"` for an Administrator, else the ids, cached per User in the App’s `list_cache` for 5 minutes (misses asked with `HIGHER_CONSISTENCY`). Fails closed: if FGA fails or hits ListObjects’ cap (10,000 on Auth0 FGA, 1,000 locally), it serves the cached answer however stale, else throws `FgaUnavailable`. `listHeld` is the same without `"all"`. Clearing sets `fetched_at` to the epoch rather than deleting, so `<app>_app` needs no `DELETE` and a cleared answer remains usable while FGA is down. Each App’s migration creates `list_cache` with its own DDL copy (ADR 0012).
- **ListUsers** (`fgaUserLister`, [ADR 0072](../../docs/adr/0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)) is for background servers acting on no request’s behalf (`InboxSubscriber`). Asked with `HIGHER_CONSISTENCY`, throws `FgaUnavailable` on failure (never “nobody”).

## Reader and writer

`Fga` and `FgaWriter` share a shape but not credentials: Auth0 FGA’s `reader` client may only read and query, its `writer` only write and delete tuples. Distinct TypeScript types enforce the split at compile time (`src/client.test.ts`). Neither retries unless given `maxRetry`. Which server gets which link (and `InboxFga` / `FgaDeploy`) is in `infra/fga.ts`; deployed stages other than `qa` and production have no links.

## Tuples

Each App writes its records’ tuples from an outbox, by their current state ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)); Worker is the model ([its README](../worker/README.md#fga-tuples)).

- **40 tuples a request**, under Auth0 FGA’s limit of 100, for every write. Writes ignore existing tuples and deletes ignore missing ones, so each is idempotent.
- **A drain takes 10 outbox rows a transaction** (about 100 tuples), skipping locked rows. Each request gets 2 s with no retry; failures throw `FgaWriteFailed` without the SDK error (which holds emails) and leave the rows.
- **App-level memberships (`app:<type>#member` and `TupleSource.grants`)** are written under a Postgres advisory lock per email, taken in key order and held until FGA answers and the transaction ends, preventing concurrent drains or the reconcile from racing a membership. A drain’s transaction idles 10 s at most so a frozen Lambda releases its rows and locks.
- **Records without an Owner** omit `owner` and `owning` from their `TupleSource`; kinds sharing one outbox name their objects via `object` ([ADR 0109](../../docs/adr/0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)).
- **An Owner email FGA can’t know** (`#`, `:`) gets no `owner` tuple and is logged with the record’s id.
- **After a write commits**, a request drains for 2 s at most, logging failures and never throwing; the sweep drains the rest.
- **On a stage without FGA**, writes succeed as no-ops so outboxes stay empty; a stage that gains FGA later needs the reconcile.
- **The reconcile** (`npm run fga:reconcile`, [docs/development/fga.md](../../docs/development/fga.md#repairing-drift)) re-enqueues every record, drains, and removes stale memberships and `grants`, and, for a source with `linkedOnlyTo`, the `coverage` links a record’s row doesn’t give. It deletes a link by enqueuing it as a past state, so the drain checks the row again first. It is idempotent and lives in `@poc/fga/reconcile` (separate from `@poc/fga/deploy`) so infra never bundles `pg`.

## Testing

Unit tests never evaluate the model (`fga model test` does, and e2e runs real OpenFGA). `@poc/fga/testing`’s `fakeAsker` answers from a table of grants (and optional `stale` grants to simulate FGA read lag); `@poc/fga/react-router.testing`’s `withFga` defaults to Administrator grants.

## The local OpenFGA

`compose.yaml` runs OpenFGA on port 8089 with its 10 s check cache on, backed by the `openfga` database in `@poc/db`’s Postgres container (port 5433). `npm run db:down -- -v` wipes its tuples with the App databases, and `fga:dev` then creates new stores with new ids: rerun it and restart `sst dev`.

It maintains two stores, `dev` and `e2e`. `npm run fga:dev` (run by `predev` and `npm run e2e`) starts OpenFGA, sets up both stores (writing the model if changed, fixed tuples, and `POC_ADMINISTRATORS` from the environment or `.env` onto `dev` — leaving Administrators untouched if `POC_ADMINISTRATORS` isn’t set, e.g. in a fresh worktree), and writes their ids to `.fga-keys.json` at the repo root (gitignored). Without `.fga-keys.json`, `sst dev`, `db:migrate` and `db:seed` stop and ask you to run `npm run fga:dev`. e2e’s global setup resets the `e2e` store with `alice` as Administrator; each External App’s e2e gets its own store (`<slug>-e2e`).

## A stage’s FGA

`qa` and production each have an Auth0 FGA store and clients made by hand ([docs/development/fga.md](../../docs/development/fga.md#a-stages-fga)). Every deploy runs `setUpFga` (`infra/fga.ts`) as the `deploy` client to write the model if changed and the fixed tuples, then pins the model id in the links. `npm run fga:administrator` grants a stage’s first Administrators; `npm run fga:external-agents` manages `external_agent_user`.
