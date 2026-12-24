# @poc/worker

The Worker App: a React Router App, framed by the Shell at `/worker/*`, that owns Workers and their database, and keeps Copies of Accounts, and of Entities' Legal Entities and Pay groups ([ADR 0061](../../docs/adr/0061-a-workers-pay-group-is-kept-by-worker-and-entities-changes-that-break-it-make-them-misassigned.md)). Its data goes through `app/data` (see `@poc/db`'s README), its Events through `@poc/events`, and its pages hear Nudges through `@poc/nudge`.

## When a User's email changes

A Worker's `email` is its Owner, the User it belongs to ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)), so when a User confirms an Email change, Worker moves their Workers to the new email ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). `WorkerSubscriber` hears Settings' `poc.settings` as well as Account's `poc.account` and Entities' `poc.entities`, and `receive` (`app/data/receive.server.ts`) hands each on by `source`; `moveWorkerEmail` (`app/data/workers.server.ts`) does the move.

- **Which Workers**: every one whose `email`, trimmed and lowercased, is the Event's `from`, Archived ones too, which stay Archived.
- **How**: each move is Worker's normal write, by System, with the reason `Email change`, so its History reads "Edited · System · Email change" and it announces `Worker changed`. The Inbox tells nobody, since the Author is System.
- **Repeats**: a Worker no longer on `from` is left alone, so a duplicate or stale Event changes nothing.
- **A clash**: where another Worker already has `to` (`workers_email_key` is on `lower(email)`), the Worker stays on `from` and a warning naming both is logged, for an Administrator to settle. The Event succeeds, since no retry could move it. Settings refuses an email another User has, so this needs a Worker whose email has no User (an Access failure).

## New Owner or Same person

A Worker's email is its Owner, so saving a changed one (trimmed and lowercased) asks, in `@poc/ui`'s `OwnerChangeDialog`, whether it's a New Owner or the Same person at a new address ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)), as Account does for its Owner email. The choice goes with the form as `ownerChange`.

- **Asked only where Settings offers the Email change**, and only of a User with `can_change_email` (an Administrator, or the Owner or a Workforce manager of the Worker's Account): `@poc/auth`'s `emailChangeOffered` says where, from what `infra/email-change.ts` sets. Elsewhere there's no dialog, any choice is ignored, and saving makes a New Owner.
- **New Owner** is the save it always was: the email changes and `Worker changed` goes out.
- **Same person** saves the other fields with the email as it was, and adds `Email change requested`, by the User, to the outbox in the same transaction (`editWorker`'s `samePerson`). Asking is no Change: with only the email changed, the Worker, its `version` and its History stay as they were. The toast says where the link was sent.
- **Where it's offered, a changed email with no choice is a 400**, and without `can_change_email` a 403, whatever was chosen.

## Who may use it

FGA decides ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), through `@poc/fga`'s asker and App gate ([its README](../fga/README.md#asking)): a User may view Worker (`can_view` on `app:worker`) as a Worker (`app:worker#member`), an Account Owner (`account_app`), a Workforce manager (`app:worker#workforce_manager`, which Account writes) or an Administrator. A Workforce manager may do with their Account's Workers what its Owner may, but move one to another Account ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)); a Payroll manager sees nothing of Worker. The model's scenarios say exactly who may do what.

- **The list** shows each User only the Workers FGA lets them see ([ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)); an Administrator's is unfiltered. With exactly one, `/` goes straight to it, in the profile split. With none, it's an empty state with Add, or, without `can_create` on `app:worker` too (only a lagging member tuple lets such a User past the gate), `NotPermitted`. When FGA doesn't answer and nothing is cached, it shows no rows, an error and Try again.
- **Clearing the list cache.** The drain clears the cached lists of every email it touches, of the User whose write it drains, and of the Owners and Account members, Workforce managers among them, of the Workers' Accounts before and after (`workerTuples`' `clearLists`), so a Worker moving Account, or one an Account Owner or Workforce manager adds, shows at once to the others. The Owners come from the Account Copy's `owner_email` and the members from its `member_emails`, which an Account Event carrying `account.members` replaces (one without keeps them, and the seed fills them from Account's seeded members); when the Copy changes, `receive` clears the lists of its Owners and Account members before and after (the members from the Event's `account.members` and `before.members`), so a new Workforce manager sees the Account's Workers at once. Account drains its tuples before it publishes the Event, so `receive` clears once FGA has the new Owner; if that drain fails, the old answer can be cached again until Account's sweep writes the tuples, then for up to the cache's 5 minutes.
- **A Worker's page** shows only the actions FGA allows. A Worker the User may not view is Not found, Archived or not, on every tab and the edit form. Its Account links to Account only when the User may view that Account.
- **Mutations** ask as mutations (`{ mutation: true }`). A move needs `can_change_account` on the Worker and `can_add_worker` on the Account it moves to. Only an Administrator may leave a Worker with no Account: for anyone else who may change it the Account is required; one who may not keeps it as it is. A refusal the form never offers is a 403.
- **The form's Account choices** are the Copy's un-Archived Accounts among those ListObjects of `can_add_worker` gives, cached as the lists are, or all of them for an Administrator. New takes `?account=` (Account's Workers tab links there) only if it's one of those.

## Tools

Worker offers the Assistant its Tools from `/tools` and `/tools/<name>`, to the Shell's server with the credential alone ([`@poc/tools`' README](../tools/README.md), [ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)). They sit in `app/tools/`, one file each, and are handed the request's `WorkerData` and asker, as a loader is. `npm run tool -w @poc/worker` runs one by hand ([docs/development/local.md](../../docs/development/local.md#running-a-tool-by-hand)). `tools.json` and `examples.json` beside them are what the Assistant's live checks give the models, held true by `committed.test.ts` ([`@poc/tools`' README](../tools/README.md#what-an-app-commits-for-the-live-checks)).

- **`find_workers`** searches and counts the Workers the User may see by name or role, by the list's own `viewableWorkers` and `searchWorkers`, through `searchWorkersAs`: at most `listSize` a page (`@poc/tools`) with the exact total, each with its id and its Shell path as a link. It returns what a row of the list shows, and `archived` lists only the Archived, as Show archived does.
  - **Its filters are `searchWorkers`' own**, in the data layer the list reads: `account` (an Account's id, or `unallocated` for the Unallocated), `country` (a two-letter code), `status`, and `eor` and `archived` as the list's Show EOR workers and Show archived. An Account is never matched by name here: Account's `find_accounts` gives its id.
  - **A count never passes for the whole when it isn't.** `searchWorkersAs` won't filter by an Account unless the User holds `can_view_workers` on it, the check Account's Workers tab makes ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)): a Worker who sees only themself is refused, not given 1 as their Account's count. An Account that doesn't exist is refused in the same words, so the refusal never says which.
  - **Without an Account's id, the result's `note` says what it covers**: every Worker for an Administrator, or only the Workers the User can see for anyone else.
  - Names have no length limit, so a page of very long ones could pass the most the Shell takes, `@poc/tools`' `resultLimitBytes`: its test holds 80-character names, roles and Account names to under it.
  - **`count_by`** (`country`, `status` or `account`) returns `counts` in place of the Workers: how many of those the query and filters match share each Country, status or Account, the Unallocated as a `null` Account. They're exact, `countWorkers` grouping the same Workers `searchWorkers` lists, and `countWorkersAs` keeps the Account rule and the `note`, so counts of only the Workers a User can see say so. A page holds `listSize` counts, as any list, largest first, with how many counts there are beside the Workers counted; its test holds a page of Accounts with 80-character names to under `resultLimitBytes`.
  - **Counting by Account gives a count only for an Account the User holds `can_view_workers` on**, unless they see every Worker: a Worker of any other Account that they see (themself, say) is left out of the counts and the total, as are the Unallocated, and the `note` says Accounts were left out. So nobody is given 1 as their Account's count.
- **`get_worker`** returns one Worker by id, as their page's header shows them, through `findWorkerAs`. Its Employer of record is the Internal Legal Entity of an EOR worker, `null` for anyone else.
  - **A Worker the User may not view is not found**, in the words for one that doesn't exist: `findWorkerAs` asks `can_view` on the Worker, as the page does.
  - **Its links** are the page's own (`app/lib/pages.ts`), given as the page gives them: the Worker's always, the Account's only for a User who may view the Account, and the Pay group's and its Legal Entity's, into Entities, only for one who may open that Legal Entity there (`payGroupViewableBy`, [Pay groups](#pay-groups)).
  - **Left out**: Notes and History, who last changed the Worker, and whether or why they're Misassigned, though the page warns an Administrator of that.
- **A Worker's status is set by hand**, so both Tools' descriptions tell the model never to use it to say who's off or on leave: that's Time's Leave.
- **An id is never a name**: `account` and `id` are `@poc/tools`' `recordId`.

## FGA tuples

Worker writes each Worker's tuples to FGA, and its Owners' membership of the Worker App, which the gate reads; Access's Permissions tab reads what a User Owns from them ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md)). How a drain writes is `@poc/fga`'s ([its README](../fga/README.md#tuples)); what Worker writes is `app/data/worker-tuples.server.ts`'s `workerTuples`, exported as `@poc/worker/tuples` for the reconcile.

- **A trigger on `workers` enqueues**: every insert, and every update that changes `email` or `account_id`. So the App's writes, an Email change's moves, the seed and hand-written SQL all enqueue. Archive and restore write no tuples: membership counts Archived Workers.
- **Who drains**: each write that may change a Worker's Owner or Account, after its commit and before publishing its Event (a failure is logged and the save still succeeds); `WorkerOutboxSweep`, with the Event outbox; the migrator, after the migrations and seed; and locally `db:migrate`, `db:seed` and e2e's rebuild (`db/local.ts`: `worker_e2e` to the `e2e` store, else `dev`).

## Pay groups

A Worker is paid in at most one Pay group, kept on the Worker with no foreign key, since the Copies may lag ([ADR 0061](../../docs/adr/0061-a-workers-pay-group-is-kept-by-worker-and-entities-changes-that-break-it-make-them-misassigned.md), which has the rule). Existing Workers, and the seed's, have none.

- **Only an Administrator changes it**, on the add and edit forms. Anyone else's save keeps it as it is, whatever the form posted, and their form shows it read-only, or, on Add, not at all. An Archived Worker's is read-only, as the rest of it is.
- **The Copies of Legal Entities and Pay groups** fill from Entities' Events. Only locally (`localSeed`, in `db/local.ts`) does the seed write Entities' seeded ones, from the hand-kept `db/seeded-entities.ts`, since no Entities runs alongside to announce them. A deployed stage's seed writes none: there, Entities' `npm run announce` fills them from what Entities really holds, which can differ from its seed. Before this, Worker's seed wrote the seeded ones on every stage. On `qa`, Entities' Pay groups migration had already given a Legal Entity a "Monthly" Pay group under another id, so the form offered that Pay group twice. Migration `2026122600` removes those duplicates.
- **The choices** are the Copies' open Pay groups of open Legal Entities that fit the Country and Account chosen on the form, so changing either offers others; "None" clears it. The form and the server share the rule (`app/lib/pay-groups.ts`), so they agree.
- **A new or changed Pay group** that the Copies don't know, that's Archived or of an Archived Legal Entity, or that doesn't fit, is refused on the field.
- **A kept Pay group** is checked only against what changed, whoever is editing: a new Country against its Legal Entity's Country, a new Account against its Account. One that no longer fits is refused beside the field that changed, naming it, until an Administrator changes or clears it, in the same save or earlier. One the Copies don't know yet never refuses. On an Administrator's form it stays chosen whatever the Country and Account, marked where it no longer fits the change, so a save never clears it unasked.
- **The page** shows the Pay group and its Legal Entity, each linked to its page in Entities only for a User who may open that Legal Entity there: an Administrator, or one holding `can_view_legal_entities` on its Account, as its Owner does ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)). Anyone else, a Workforce manager included, sees them as plain text. It hears the Nudges for its own Pay group and Legal Entity.
- **Misassigned** is worked out as a Worker is read, from the Worker and the Copies, never stored, so it clears as soon as its cause is undone. Reading a Worker gives the reasons, and the list's filter finds the same Workers in SQL, which a test keeps in step. A Pay group or Legal Entity the Copies don't know yet isn't Misassigned. The page warns an Administrator with every reason. The list's filter, combined with Show archived and the search, is offered only to an Administrator, and anyone else's is ignored.
- **An EOR worker** ([ADR 0064](../../docs/adr/0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)) is worked out as Misassigned is, never stored: a Worker with an Account whose Pay group's Legal Entity, as the Copies know it, is Internal (`employerOfRecord` in `app/data/workers.server.ts`, beside its SQL twin `isEorWorker`). Archived or Misassigned, they're still one. The page marks them with an amber "EOR" badge beside the Pay group, whose Legal Entity it names, to anyone who may view the Worker. The list's "Show EOR workers" filter (`?eor`) finds the same Workers in SQL, which a test keeps in step; it's offered to everyone, within the Workers they may see, and combines with Show archived and Show misassigned. Moving one to another Account keeps the Pay group with no warning, since an Internal one fits any Account; moving them to none makes them Unallocated.
- **A Misassigned Worker's edit form** keeps their Pay group chosen, marked Archived where it is, so an Administrator saves other fields without moving them: the server allows a kept Pay group while the Country and Account stay as they are. A Pay group the Copies don't know yet is kept the same way, as "Unknown pay group".
- **Each change** is a Change in the History, shown by the Copies' current names, and goes out on `Worker changed`, so the Inbox tells the Owners.

## Start date and Leaving date

A Worker's **Start date** is their first day employed, and their optional **Leaving date** their last, inclusive. Time pro-rates their Entitlement between them and refuses Time off outside them; nothing else follows from either in Worker: no status change, no Archive when the Leaving date passes.

- **Who may change them**: their Account's Owner or an Administrator (`can_change_account`, which a Workforce manager lacks), but never the Worker themself (`owner` on the Worker), even one who is also their Account's Owner (`datesEditable` in `app/lib/worker-actions.server.ts`). Anyone else's form shows both read-only, still submitted, and a changed one from them is a 403. A new Worker's are the adder's to set.
- **Validation**: the Leaving date is optional, past or future, and clearable. It can't be before the Start date: the refusal sits on the field being changed (`datesOutOfOrder` in `app/lib/worker-checks.ts`), the Start date if only it moved, otherwise the Leaving date. Dates already out of order that a save doesn't change aren't refused. `editWorker` and `addWorker` say so as they save (`startAfterLeaving`, `leavingBeforeStart`), the browser beforehand. No database check pairs them, so the server one deploy behind, which knows no Leaving date, can still move the Start date (ADR 0012).
- **A form without `leavingDate`**, as one from before Leaving dates sends, keeps the Worker's.
- **Where it shows**: on the form straight after Start date; on the Worker's page as "Leaving", beside "Started", only when set; never in the list. Each change is an ordinary `edited` Change, and `Worker changed` carries it as `leavingDate` (`@poc/events`' `workerRecord`), so the Inbox tells the Owners.
- **The seed** gives Kenji Watanabe a Leaving date to come (2027-03-31) and José Alvarado one gone (2026-03-31), and starts Moussa Ndiaye in 2026 (2026-04-13), for Time; Time's hand-kept Copy (`external/time/db/seeded-workers.ts`) should match.

## Notes

A Worker's Notes tab (`app/routes/worker-notes.tsx`, at the Worker's own address) lists its **Notes** newest first, paged by `notes-page` as the Changes tab is by `changes-page`, with a form above them for a User who may add one.

- **Reading** needs `can_view` on the Worker, as every tab does. **Adding** needs `can_edit`, asked again with `HIGHER_CONSISTENCY` by the action, and a Worker that isn't Archived: there's no form on an Archived one, and a Note from a form opened before it was Archived is refused with an error toast. So a Worker reads and adds Notes about themself.
- **A Note is add-only**: the factory (`listNotes`, `addNote`) has no update or delete, and the `notes` table refuses both, even to its owner. Its Author is a snapshot, so an Email change leaves it as written.
- **Adding one is not a Change**: it writes no History and leaves the Worker's `version`, `updatedAt` and `updatedBy` alone. `addNote` runs in `writeAndAnnounce`'s transaction, which locks the Worker `for share` so an Archive can't slip in between its check and its insert. In that transaction it adds a `Worker note added` Event (ids only, never the text) to the outbox. `NudgeForwarder` turns it into a `worker` Nudge, which the Worker's page (`worker.tsx`) hears for its own id, revalidating the Notes tab on other open pages.
- **Once added**, the page shows the first page of Notes, the new one on top, and the form starts again, empty. There's no toast: the Note at the top says it was kept.
- **The text** is trimmed, then 1 to 2,000 characters: `noteInput` (`app/data/worker-input.server.ts`) is the authority, and `checkNote` (`app/lib/worker-checks.ts`) its browser copy, as [Form errors](#form-errors) has it.
- **The seed** adds three Notes to each seeded Worker who works for an Account, by that Account's Owner (a Worker with no Account gets none), with ids fixed from the Worker's, so a reseed adds none twice.

## Refilling Copies of Workers

A **Copy** of Workers fills only from the Events announced after its subscriber exists, so an App that starts keeping one on a stage where Workers already exist (Entities, [ADR 0064](../../docs/adr/0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)), or a Copy left stale by an Event in a failure queue, needs every Worker announced again. `npm run announce` does that, as Account's does for Accounts ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)): `announceWorkers` (`app/data/announce.server.ts`) reads every Worker as `worker_app`, Archived ones included, and puts one `Worker announced` on the stage's Bus for each, whole, Pay group included, at its current `version`, by System, 10 at a time. It writes nothing: no `version`, Change or outbox row.

- **Who acts on it**: the Apps that keep a Copy of Workers, each receiver as `@poc/events`' [Worker announced](../events/README.md#worker-announced) says.
- **It's safe to run again.** If PutEvents refuses some, it carries on, then says how many it couldn't announce and exits non-zero: run it again.
- **When to run it**: once on each stage after Entities first deploys its Copy of Workers and its rule hearing `poc.worker`, and whenever a Copy of Workers is stale (a `Worker` Event in `<App>FailedEvents`). Run before Entities' rule exists, the Events reach Account and Home but not Entities.

It runs under `sst shell`, as Account's does (Account's README, "Refilling Copies of Accounts", has the Session Manager steps for `qa` and production), with `WorkerDatabase` in place of `AccountDatabase`. From the repository's root:

```sh
npx sst shell --stage <stage> -- npm run announce -w @poc/worker
npx sst shell --stage <stage> -- env PGHOST=localhost PGPORT=15432 npm run announce -w @poc/worker
```

The first reads your local `worker` database; the second, a deployed stage's through a port forward. It ends by saying how many Workers it announced, and on which Bus.

## Form errors

The add and edit form and the Notes form check inline with `@poc/ui`'s `FormField` and `useInlineChecks` (see its README's Forms). `app/lib/worker-checks.ts` is the browser's copy of the server's schemas, which stay the authority: the two share their messages, and `worker-checks.test.ts` checks they agree. Change both together.

## Toasts

Every save ends with a toast in Worker's own frame, naming the Worker ("Saved Ada Lovelace", "Archived …", "Restored …"), drawn by `@poc/ui`'s `sonner`. It's in the App's frame, never the Shell's, so it works in Isolation too, and follows the theme `<html>` shows ([ADR 0007](../../docs/adr/0007-the-shell-tells-each-app-frame-its-theme.md)).

- **The frame that submitted shows the toast**, from each saving route's `clientAction` (`toastSubmission`, `app/lib/submission-toast.ts`), once the server action redirects, returned or thrown, rather than by the page watching itself load, which a fast load or a slow device can skip. It's not a flash cookie or a query parameter carried across the redirect: cookies in cross-origin frames are fragile, and a query parameter would reach the Shell's address bar through the Location report, so a reload or a shared link would show it again. So every form posts a `name`, hidden on Archive and restore, for the toast to name.
- **No toast** for invalid input or an expected refusal (`emailTaken`, `accountUnavailable`), which the form shows inline, nor for a Nudge's revalidation or a reload. Forms mark invalid fields with `invalidIn(actionData)`, as action data may be `{ unsaved: true }` instead.
- **A network failure or a 5xx** on a save shows an error toast ("Couldn't save Ada Lovelace: something went wrong. Try again.") and keeps the page and what was typed. Each saving route's `clientAction` wraps its server action (`toastSubmission`, or `toastUnexpectedFailure` for the Note form, which says nothing when it works), answering `{ unsaved: true }` with a 500 so nothing reloads from a server that may be down. Other error responses, such as a 404, go on as before.
- **An edit to a Worker Archived since the form opened** leaves for its read-only page with "Couldn't save Ada Lovelace: it was archived by someone else" (`leaveUnsaved`, with a 409 so the edit page doesn't reload first). What was typed is lost.
- **Error toasts stay until dismissed** and are announced assertively. The Archive dialog closes as it submits, so a failure's toast isn't hidden behind it.

## Tests

Route tests drive the real route modules with `createRoutesStub` against the test database, under `app/test/test-root.tsx`'s `TestRoot` (the page, the root's toasts, and a "Nudge" button). `app/test/` holds the helpers for toasts, failing server actions and FGA grants. `db/` and `app/data/` tests need Docker.
