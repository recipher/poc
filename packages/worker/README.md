# @poc/worker

The Worker App: a React Router App framed by the Shell at `/worker/*` that owns Workers and their database, and keeps Copies of Accounts, and of Entities’ Legal Entities and Pay groups ([ADR 0061](../../docs/adr/0061-a-workers-pay-group-is-kept-by-worker-and-entities-changes-that-break-it-make-them-misassigned.md)). Its data goes through `app/data` (see `@poc/db`’s README), its Events through `@poc/events`, and its pages hear Nudges through `@poc/nudge`.

## When a User’s email changes

A Worker’s `email` is its Owner ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)), so when a User confirms an Email change, Worker moves their Workers to the new email ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)) via `WorkerSubscriber` (`app/data/receive.server.ts` → `moveWorkerEmail`).

- **Which Workers**: every Worker whose trimmed, lowercased `email` matches `from`—including Archived ones, which stay Archived.
- **How**: each move is a normal write by System with reason `Email change`, announcing `Worker changed`. Inbox notifies nobody because the Author is System.
- **Repeats**: a Worker no longer on `from` is untouched, so duplicate or stale Events are no-ops.
- **Clashes**: if another Worker already holds `to` (`workers_email_key` is on `lower(email)`), the Worker stays on `from` and a warning naming both is logged for an Administrator to resolve. The Event succeeds because retrying cannot fix it. Settings rejects emails held by another User, so this only occurs when a Worker’s email has no User (an Access failure).

## New Owner or Same person

Because a Worker’s email is its Owner, saving a changed email asks via `@poc/ui`’s `OwnerChangeDialog` whether it is a New Owner or the Same person at a new address ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)), matching Account’s Owner email flow.

- **Only asked where Settings offers Email change** (`@poc/auth`’s `emailChangeOffered`, configured by `infra/email-change.ts`) and only for Users with `can_change_email` (Administrator, Account Owner, Workforce manager, HR manager or HR team member). Elsewhere there is no dialog, any choice is ignored, and saving makes a New Owner.
- **New Owner** changes the email and announces `Worker changed`.
- **Same person** saves other fields with the email unchanged and writes `Email change requested` to the outbox in the same transaction. Requesting is not a Change: if only the email changed, the Worker’s `version` and History stay untouched.
- **Where offered, a changed email without a choice is a 400**, and without `can_change_email` is a 403 regardless of choice.

## Who may use it

FGA decides ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md), [`@poc/fga`’s README](../fga/README.md#asking)): a User may view Worker (`can_view` on `app:worker`) as a Worker (`app:worker#member`), an Account Owner (`account_app`), a Workforce manager or HR manager (`app:worker#workforce_manager` and `app:worker#hr_manager`, written by Account), an HR team member (`app:worker#hr_team_member`, written by Entities) or an Administrator. A Workforce manager or HR manager may do with their Account’s Workers what its Owner may, except move one to another Account ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)); a Payroll manager sees nothing of Worker. An HR team member may do the same with the Workers their teams cover, Unallocated ones included, but adds none ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)).

- **List filtering and caching**: non-Administrators see only the Workers FGA’s `ListObjects` returns, cached per User in Worker’s database ([ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)); an Administrator’s list is unfiltered. When FGA is unreachable with nothing cached, the list shows an error and retry rather than silently hiding rows.
- **Clearing the list cache**: the tuple drain clears cached lists for every touched email, the acting User, and the Owners and Account members (including Workforce managers and HR managers) of the Workers’ Accounts before and after (`workerTuples`’ `clearLists`). Owners and members come from the Account Copy (`owner_email`, `member_emails`); when the Copy changes, `receive` clears lists for Owners and members before and after. It also clears an Operations team’s members’, before and after, on Entities’ Events, as an HR team covers Workers. Account drains its tuples before publishing its Event so `receive` clears after FGA has the new Owner; if that drain fails, a stale answer may be cached until Account’s sweep runs, then for up to the cache’s 5-minute TTL.
- **Pages and mutations**: an unviewable Worker is Not found on every tab and edit route. Mutations check FGA with `{ mutation: true }`. Moving a Worker requires `can_change_account` on the Worker and `can_add_worker` on the destination Account. Only an Administrator may leave a Worker with no Account. Refusals the form never offers return 403.
- **A save can end the User’s own access**: an HR team member who changes a Worker’s Country or Region may no longer cover them, so the save lands on the list, not on a Not found page.

## Tools

Worker serves the Assistant’s Tools from `/tools` and `/tools/<name>` to the Shell’s server with the signed assertion alone ([`@poc/tools`’ README](../tools/README.md), [ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)). Definitions sit in `app/tools/`; run one by hand with `npm run tool -w @poc/worker` ([docs/development/local.md](../../docs/development/local.md#running-a-tool-by-hand)). `tools.json` and `examples.json` are kept in sync with the definitions by `committed.test.ts` ([`@poc/tools`’ README](../tools/README.md#what-an-app-commits-for-the-live-checks)).

- **A count never passes for the whole when it isn’t**: `searchWorkersAs` refuses to filter by an Account unless the User holds `can_view_workers` on it ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md))—using the same refusal as for a missing Account so existence isn’t leaked. Grouping by Account (`countWorkersAs`) similarly omits any Account the User lacks `can_view_workers` on (and Unallocated) for non-Administrators, noting the omission in `note`. Without an Account filter, `note` states whether the result covers all Workers or only those the User can see.
- **Visibility and links**: `findWorkerAs` treats an unviewable Worker as not found. Record links come from `@poc/chrome/record-pages` and are omitted unless the User may open the target (Account via `accountViewable`, Entities via `payGroupViewableBy`).
- **Payload size**: names have no length limit, so `find_workers` tests hold pages of 80-character names, roles and Account names under `@poc/tools`’ `resultLimitBytes`.
- **Manual `status`**: a Worker’s `status` is set by hand, so Tool descriptions instruct the model never to use it to answer who is off or on leave (that is Time’s Leave).

## FGA tuples

Worker writes each Worker’s tuples to FGA, and its Owners’ membership of the Worker App, which the gate and Access’s Permissions tab read ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md), [`@poc/fga`’s README](../fga/README.md#tuples)). `app/data/worker-tuples.server.ts`’s `workerTuples` is exported as `@poc/worker/tuples` for reconcile.

- **A trigger on `workers` enqueues** every insert and every update changing `email`, `account_id`, `country` or `region`, so App writes, Email changes, the seed and manual SQL all enqueue. Archive and restore write no tuples: membership and coverage include Archived Workers.
- **Each Worker is linked to its Country, and to its Region if it has one** (`recordCoverage`), Unallocated and Archived ones too, so the HR teams there cover it ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)). The drain can’t tell who those teams’ members are, so a Worker that enters or leaves a Country or Region can take the list cache’s 5 minutes to show in their lists.
- **Who drains**: each write that may change Owner, Account, Country or Region, after commit and before publishing its Event (failures are logged and the save still succeeds); `WorkerOutboxSweep` alongside the Event outbox; the migrator after migrations and seed; and locally `db:migrate`, `db:seed` and e2e’s rebuild (`db/local.ts`: `worker_e2e` drains to the `e2e` store, else `dev`).

## Pay groups

A Worker is paid in at most one Pay group, stored without a foreign key because Copies may lag ([ADR 0061](../../docs/adr/0061-a-workers-pay-group-is-kept-by-worker-and-entities-changes-that-break-it-make-them-misassigned.md)).

- **Permissions and kept Pay groups**: only an Administrator may change a Worker’s Pay group; anyone else’s save keeps it unchanged regardless of form input. A new or changed Pay group must be open, belong to an open Legal Entity, and fit the chosen Country and Account (`app/lib/pay-groups.ts`, shared by client and server). A _kept_ Pay group is validated only against a changed Country or Account—never refusing while those stay unchanged, and never refusing if the Copies don’t know the Pay group yet—so Admins can edit other fields of a Misassigned Worker without clearing it unasked.
- **Local vs deployed Copies**: Legal Entity and Pay group Copies fill from Entities’ Events. Only locally (`localSeed` in `db/local.ts`) does the seed write `db/seeded-entities.ts`, since Entities isn’t running alongside. Deployed stages seed none and fill via Entities’ `npm run announce`; migration `2026122600` cleaned up earlier `qa` duplicates from when Worker seeded them everywhere.
- **Derived states**: both **Misassigned** and **EOR worker** ([ADR 0064](../../docs/adr/0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)) are computed on read from the Worker and Copies, never stored, so they update immediately as Copies change. Unknown Copies are not treated as Misassigned. Each has a SQL twin for list filtering kept in sync by tests. Moving an EOR worker to another Account keeps their Internal Pay group without warning (an Internal Legal Entity fits any Account).
- **Entities links**: Pay group and Legal Entity link to Entities only for an Administrator or a User with `can_view_legal_entities` on the Account ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)); Workforce managers and HR team members see plain text.

## Start date, Service date and Leaving date

Time pro-rates Entitlement between a Worker’s **Start date** and optional **Leaving date** (inclusive) and refuses Time off outside them, and picks Allowance Steps from their optional **Service date** ([ADR 0105](../../docs/adr/0105-a-leave-year-has-one-allowance-and-a-policy-chooses-which-year-a-step-counts-from.md)). Nothing automatic follows in Worker (no status change or Archive when the Leaving date passes).

- **Who may change them**: an Account Owner or Administrator (`can_change_account`, which Workforce managers, HR managers and HR team members lack), but never the Worker themself (`owner` on the Worker)—even when they are also their Account’s Owner (`datesEditable` in `app/lib/worker-actions.server.ts`). A changed date from anyone else returns 403.
- **Ordering and backwards compatibility**: `leavingDate >= startDate` and `serviceDate < startDate`, validated in application code (`app/lib/worker-checks.ts`, `app/data/workers.server.ts`), ignoring already out-of-order dates that a save doesn’t touch. No database `CHECK` pairs them, so a server one deploy behind can still move `startDate` ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), and forms omitting `serviceDate` or `leavingDate` preserve existing values.
- **Seed alignment**: `db/seed.ts` seeds specific Start, Service and Leaving dates for Time’s [Steps](../../external/time/README.md#seeded-steps) and [Leave years](../../external/time/README.md#seeded-leave-years-by-the-start-date); keep Time’s hand-kept Copy (`external/time/db/seeded-workers.ts`) in sync when changing them.

## Notes

- **Permissions**: reading requires `can_view`; adding requires `can_edit` (checked with `HIGHER_CONSISTENCY` in the action) on a non-Archived Worker, so Workers may read and add Notes about themself.
- **Add-only and immutable**: the `notes` table refuses `UPDATE` and `DELETE` even to its owner. Author is a snapshot, so an Email change leaves existing Notes as written.
- **Not a Change**: adding a Note writes no History and leaves `version`, `updatedAt` and `updatedBy` untouched. `addNote` locks the Worker `for share` inside `writeAndAnnounce`’s transaction so a concurrent Archive cannot slip in, and writes a `Worker note added` Event (ids only, never note text) to the outbox so `NudgeForwarder` nudges other open pages.
- **Seed**: seeded Notes use deterministic ids derived from their Worker’s id so reseeds are idempotent.

## Refilling Copies of Workers

A **Copy** of Workers fills only from Events announced after its subscriber exists, so an App starting a new Copy on a stage with existing Workers (such as Entities, [ADR 0064](../../docs/adr/0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)), or a Copy left stale by a failed Event, needs every Worker announced again ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)). `npm run announce` (`app/data/announce.server.ts`) reads every Worker as `worker_app` (including Archived) and publishes `Worker announced` to the stage’s Bus 10 at a time, writing no `version`, Change or outbox row.

- **Receivers**: see [`@poc/events`’ Worker announced](../events/README.md#worker-announced).
- **Safe to re-run**: if `PutEvents` refuses some entries, it continues, reports how many failed and exits non-zero—re-run it.
- **When to run**: once per stage after a new subscriber’s rule hearing `poc.worker` deploys, and whenever a Copy is stale (`<App>FailedEvents`).

Run under `sst shell` (see Account’s README, “Refilling Copies of Accounts”, for the `qa`/production Session Manager tunnel, using `WorkerDatabase`):

```sh
npx sst shell --stage <stage> -- npm run announce -w @poc/worker
npx sst shell --stage <stage> -- env PGHOST=localhost PGPORT=15432 npm run announce -w @poc/worker
```

The first reads the local `worker` database; the second reads a deployed stage’s through a port forward.

## Form errors

Forms check inline with `@poc/ui`’s `FormField` and `useInlineChecks`. `app/lib/worker-checks.ts` is the browser copy of the server’s schemas (which remain the authority), kept in sync by `worker-checks.test.ts`—change both together.

## Toasts

Saves show a toast in Worker’s own frame through `Toasts` from `@poc/chrome/components/toasts`, never the Shell’s, so it works in Isolation and follows the frame’s theme ([ADR 0007](../../docs/adr/0007-the-shell-tells-each-app-frame-its-theme.md)).

- **Shown from `clientAction` on redirect** (`toastSubmission` from `@poc/ui/react-router`, saying what `app/lib/worker-toasts.ts` has), not via a flash cookie (fragile in cross-origin frames) or a query parameter (leaks into the Shell’s address bar via Location reports and replays on reload/share). Forms submit a `name` (hidden on Archive/restore) for the toast to display.
- **Error handling**: invalid input and expected refusals render inline with no toast. Network failures and 5xx responses return 500 `{ unsaved: true }` from `clientAction` to prevent React Router from reloading against a down server while showing an error toast. Editing a Worker archived since the form opened redirects to the read-only page with 409 (`leaveUnsaved`) so the edit form doesn’t reload first. Error toasts stay until dismissed and are announced assertively; an Archive that fails says so in its dialog, which stays open, as a toast would be hidden behind it.

## Tests

Route tests drive real route modules with `createRoutesStub` against the test database under `app/test/test-root.tsx`’s `TestRoot`, with helpers in `app/test/`.
