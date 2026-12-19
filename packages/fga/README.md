# @poc/fga

Fine-grained authorization: what a User may see and do, which FGA alone decides ([ADR 0033](../../docs/adr/0033-fga-knows-a-user-by-email-and-answers-every-permission-as-a-relation.md)). Auth0 FGA on `qa` and production ([ADR 0039](../../docs/adr/0039-qa-and-production-use-auth0-fga-made-by-hand-everything-else-runs-openfga-locally-and-the-deploy-writes-the-model.md)), OpenFGA in Docker locally ([ADR 0038](../../docs/adr/0038-local-openfga-keeps-its-tuples-in-the-local-postgres-in-fixed-stores-with-its-check-cache-on.md)). It holds the model, runs the local OpenFGA, and is the one place that asks FGA ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): the Shell's navigation, every gated App's gate, and `@poc/auth` before starting an Impersonation. Holidays vendors it, to ask FGA itself. This README is the home for FGA's facts; other docs link here. What each entry point offers is in `package.json`'s `exports` and the files they name.

## The model

`model/model.fga` is the model; `model/model.fga.yaml` holds its scenarios, one for each kind of User. `npm test` runs them with `fga model test` in Docker (`openfga/cli`), and they're the only tests that evaluate the model. A User is `user:<lowercased email>` (`userObject` refuses one with `#` or `:`); every record and gated App links to `platform:poc`, which holds the Administrators. `src/model.ts` names the gated Apps, the gated Unmigrated Applications (each an `app:<slug>` with only fixed tuples, which `visibleApps()` answers for as it does a gated App, and no App gate names), and the fixed tuples written with the model.

- **`can_use_tools` on an `app`** is what a tool endpoint asks ([`@poc/tools`](../tools/README.md#the-tool-gate)): whoever holds `can_view` there, or is its `tool_user`. `tool_user` accepts only every User at once (`user:*`, the model's one wildcard), for an App whose Tools answer Users who can't view it, and grants no viewing. One fixed tuple grants it, on Holidays ([ADR 0093](../../docs/adr/0093-an-administrators-only-app-answers-every-user-through-a-relation-in-fga-and-a-lapsed-licence-deletes-the-conversations-that-carried-holidays.md)).
- **Change both files**, and keep the model backwards-compatible with the code one deploy behind, which still asks under the old model's id: expand, then contract ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).
- **A model is written again only when its meaning changed**: OpenFGA gives a type's relations back sorted, so the two are compared as sorted JSON, not as text.

## Asking

- **One asker per request**, bound to the request's User: `getUser`'s email, so the Impersonated User's during an Impersonation. It remembers its answers for the request; nothing else is cached but lists. Next's `asker(email)` is memoised with React's `cache()`, which works only during a render: in a route handler each call makes a new asker, so make one per request.
- **Consistency.** On a read, a "no" is asked again once with `HIGHER_CONSISTENCY`, since a fresh write only turns a "no" into a "yes". A check guarding a change passes `{ mutation: true }` and is asked consistently from the start, so a former Owner can't act while reads lag; it reuses only a consistent remembered answer. `visibleApps()` and `checkEach()` never ask again: the sidebar and Home accept FGA's lag.
- **`FgaUnavailable` is never a "no".** It's thrown when a request times out (2 s) or fails twice, is throttled, or a BatchCheck answers one check with an error, and by every question on a stage without FGA. Gates answer it with a 503, never Not permitted. Its logs name the call, relations and objects, never the email.
- **A BatchCheck takes at most 50 questions** (`maxChecks`): `can` and `checkEach` refuse more, and so does `fakeAsker`.
- **The gate** (`appGate`) goes last in a gated App's root middleware, after `frameMiddleware`, so a top-level load still gets the Bridge. Running before any loader or action, it covers a single-fetch request for one page's data (`?_routes=`, which skips the root loader). A "no" is a 403 and FGA's silence a 503, each carrying the root loader's data for `@poc/frame`'s `useRootData`; `/auth/*` goes through. It's App-wide only: a loader or action still checks its record, and a record the User may not view is a 404, never the gate's 403, so the answer doesn't say the record exists.
- **Lists** filter by ListObjects ([ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)): `"all"` for an Administrator, else the ids, cached per User in the App's `list_cache` for 5 minutes, a miss asked with `HIGHER_CONSISTENCY`. It fails closed: when FGA doesn't answer, or answers with as many ids as ListObjects' cap (10,000 on Auth0 FGA, 1000 locally), it serves the cached answer however stale, else throws `FgaUnavailable`. Clearing sets `fetched_at` to the epoch rather than deleting, so the App's role needs no `DELETE` and a cleared answer is still there while FGA is down. Each App's migration creates `list_cache` with its own copy of the DDL (ADR 0012).

- **Who holds a relation** (`fgaUserLister`, [ADR 0072](../../docs/adr/0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)): ListUsers, for a server acting on no request's behalf, `InboxSubscriber` finding whom to tell. It answers the emails of the `user:` objects, asked with `HIGHER_CONSISTENCY`, and throws `FgaUnavailable` as the asker does, never "nobody". `unavailableUserLister` stands in without a link.

## Reader and writer

The `Fga` and `FgaWriter` links share a shape but not credentials: Auth0 FGA's `reader` client may only read and query, its `writer` only write and delete tuples. So they have distinct types, each makes only its own client, and a read through the writer or a write through the reader fails `tsc` (`src/client.test.ts`). Something that does both, as Access does, holds one of each (`TupleClients`). Neither retries unless given `maxRetry`. `infra/fga.ts`'s `fgaLinks(app)` gives every server `Fga`, and only Worker, Account and Access `FgaWriter`; `inboxFgaLinks()` gives `InboxSubscriber` `InboxFga`, a reader of its own client, `inbox`. The `deploy` client (the `FgaDeploy` link) is for the deploy and the hand-run scripts alone; a deployed stage other than `qa` and production has no links.

## Tuples

Each App writes its records' tuples from an outbox, by their current state ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)); Worker is the model ([its README](../worker/README.md#fga-tuples)).

- **40 tuples a request**, under Auth0 FGA's limit of 100, for every write: drains, store setup and e2e's reset. Writes ignore a tuple that's there already and deletes one that isn't, so each is idempotent.
- **A drain takes 10 outbox rows a transaction** (about 100 tuples), skipping rows another drain holds. Each request gets 2 s and no retry; a failure throws `FgaWriteFailed`, carrying no SDK error (those hold emails), and leaves the rows.
- **`app:<type>#member` is written under a Postgres advisory lock per email**, taken in key order and held until FGA has answered and the transaction ends, so concurrent drains (and the reconcile) can't race a membership. A drain's transaction may idle 10 s at most, so a Lambda frozen mid-write releases its rows and locks.
- **Other memberships a record grants** go in its `TupleSource`'s `grants`, each a relation on an `app:` object kept while any record grants it, under the same lock: Account's `app:account#account_member`, for an Account member, `app:entities#payroll_manager` and `app:payroll#payroll_manager`, for a Payroll manager, and `app:worker#workforce_manager`, for a Workforce manager ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)).
- **An Owner email FGA can't know** (`#`, `:`) gets no `owner` tuple, and is logged with the record's id.
- **After its write commits**, a request drains for 2 s at most, logging a failure and never throwing; the sweep drains the rest.
- **On a stage without FGA** every write succeeds and writes nothing, so drains empty their outboxes quietly, and a stage that gets FGA later needs the reconcile.
- **The reconcile** (`npm run fga:reconcile`, [docs/development.md](../../docs/development.md#repairing-drift)) enqueues every record again and drains, then deletes the memberships of emails that own nothing, and the `grants` of emails nothing grants them. Running it again changes nothing. It lives in `@poc/fga/reconcile`, apart from `@poc/fga/deploy`, so infra never bundles `pg`.

## Testing

Unit tests never evaluate the model: `fga model test` does, and e2e runs real OpenFGA. `@poc/fga/testing`'s `fakeAsker` answers from a table of grants; given `stale` grants too, it answers as FGA does just after a write, a read "yes" from either and a mutation from `grants` alone. `@poc/fga/react-router.testing`'s `withFga` gives an Administrator's grants unless told otherwise.

## The local OpenFGA

`compose.yaml` runs OpenFGA with its HTTP API on port 8089 and its check cache on at 10 s, so a check can be 10 s stale unless asked with `HIGHER_CONSISTENCY`. Its data is the `openfga` database in `@poc/db`'s Postgres container, reached through the host's port 5433, so `npm run db:down -- -v` wipes its tuples with the App databases, and `fga:dev` then makes the stores again with new ids: rerun it, then restart `sst dev`.

It has two stores, `dev` and `e2e`. `fga:dev`, which `npm run dev`'s `predev` and `npm run e2e` run, sets both up (the model if its meaning changed, the fixed tuples, and the emails in `POC_ADMINISTRATORS`, from the environment or `.env`, as the `dev` store's Administrators, removing any no longer listed; run from a checkout where it isn't set at all, such as a second worktree with no `.env`, it leaves the Administrators as they are) and writes their ids to `.fga-keys.json` at the repo root (gitignored). Under `sst dev`, and so in Isolation, both links point at `dev` from that file, with no credentials. Without the file, `sst dev`, `db:migrate` and `db:seed` stop and say to run `npm run fga:dev`. e2e's global setup empties the `e2e` store and seeds it with `alice` its one Administrator; an External App's e2e gets a store of its own by name: Holidays' `holidays-e2e`, Entities' `entities-e2e` and Time's `time-e2e`.

| Script     | Does                                                                      |
| ---------- | ------------------------------------------------------------------------- |
| `fga:dev`  | `fga:up`, sets the `dev` and `e2e` stores up, and writes `.fga-keys.json` |
| `fga:up`   | starts Postgres, migrates the `openfga` database, and starts OpenFGA      |
| `fga:down` | stops OpenFGA (`db:down` stops it too)                                    |

## A stage's FGA

`qa` and production each have an Auth0 FGA store and clients made by hand ([docs/development.md](../../docs/development.md#a-stages-fga) has the runbook). Every deploy, as the `deploy` client, writes the model only if its meaning changed and the fixed tuples, then pins the model id in the links (`setUpFga`, from `infra/fga.ts`). `npm run fga:administrator` grants a stage's first Administrators; after that, an Administrator makes or removes another in Access.
