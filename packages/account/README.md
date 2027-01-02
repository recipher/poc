# @poc/account

The Account App: a React Router App, framed by the Shell at `/account/*`, that owns Accounts and their database, and keeps Copies of Workers, Entities’ Legal Entities, and Holidays’ Country-years. Its data goes through `app/data` (see `@poc/db`’s README), its Events through `@poc/events`, and its pages hear Nudges through `@poc/nudge`.

## When a User’s email changes

An Account’s `ownerEmail` is its **Owner** ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)), so when a User confirms an Email change, Account moves their Accounts and their memberships as an Account member to the new email, even on another domain ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). `AccountSubscriber` hears Settings as well as Worker (`app/data/receive.server.ts`).

- **Every Account owned by `from` moves**, Archived ones too (staying Archived), each in its own transaction as a System write with reason `Email change` and `Account changed` in the outbox.
- **Repeats change nothing**: an Account no longer owned by `from` is left alone.
- **No clash**: an Owner may own any number of Accounts, so `to` already owning some is no obstacle. (Worker’s move can clash: see its README.)
- **Nobody is told**: the Inbox tells nobody of a write by System, and Access finds the User for the new email already there.

## New Owner or Same person

Saving a changed Owner email asks whether it’s a New Owner or the Same person at a new address ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)).

- **Asked only where Settings offers the Email change** (`@poc/auth`’s `emailChangeOffered`, from `infra/email-change.ts`), and only of a User with `can_change_owner`. Elsewhere there’s no dialog, any choice is ignored, and saving makes a New Owner.
- **Same person** saves the other fields with the email unchanged and adds `Email change requested` to the outbox in the same transaction. Asking is no Change: with only the email changed, the Account, its `version` and its History stay untouched. Whether Settings starts the change, and when the Owner confirms, Account doesn’t hear.

## Who may use it

FGA decides, asked live as the request’s User ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): `can_view` on `app:account`, which an Account Owner, an Account member, an Account team member and Administrators have. Account is `gated` in `@poc/chrome`’s registry, so the Shell shows and frames it only to them.

- **The gate**, the root’s last middleware (`@poc/fga`’s `appGate`), runs before any loader or action, since a page, its data (`.data`, `?_routes=`) or an action can be requested directly. A “no” is 403 (`NotPermitted` carrying the root loader’s data so framing and Isolation’s chrome still work); FGA’s silence is 503 (`FgaUnavailable`), never Not permitted. A stage without the `Fga` link answers every question with `FgaUnavailable`.
- **Loaders and actions still check the record.** An Account the User can’t view is 404 from every loader, never the gate’s 403. Every write asks its relation again with `HIGHER_CONSISTENCY`, so a former Owner can’t act while FGA’s reads lag.
- **The list filters by `list_cache`** ([ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)); an Administrator’s is unfiltered. When FGA doesn’t answer and nothing is cached, the list fails closed.
- **A User who may see exactly one Account** (Archived included) goes straight to it with no list or Add; an Administrator always gets the list.
- **An edit can end its Author’s own access**: a new Country or Region can take the Account out of an Account team member’s coverage, so the save then goes to the list, not to a page that’s Not found.
- **The Workers tab** requires `can_view_workers` on the Account (Owner, Workforce manager, HR manager or Administrator, never a Payroll manager or an Account team member; [ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md), [ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)); without it the Account’s address goes to its Legal Entities tab.
- **The Legal Entities tab** shows to anyone who may view the Account, but its rows link into Entities only with `can_view_legal_entities` on the Account (Owner, Payroll manager, Account team member or Administrator, never a Workforce manager or an HR manager; [ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md), [ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)). Only an Administrator may add one, and not to an Archived Account.

## Tools

Account offers the Assistant its Tools from `/tools` and `/tools/<name>` ([`@poc/tools`’ README](../tools/README.md), [ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)). They live in `app/tools/`, run by hand with `npm run tool -w @poc/account` ([docs/development/local.md](../../docs/development/local.md#running-a-tool-by-hand)), and their committed `tools.json` and `examples.json` are checked by `committed.test.ts` ([`@poc/tools`’ README](../tools/README.md#what-an-app-commits-for-the-live-checks)).

- **Result size**: Account names and emails have no length limit, so each Tool’s test holds full pages of long names and emails under `@poc/tools`’ `resultLimitBytes`.
- **Holidays data**: `get_account` scopes Closures and Worked Holidays to one year (defaulting to the current year so older years don’t crowd out recent ones) and enriches Worked Holidays from Account’s Copy of Holidays, so it declares `carriesHolidays` ([ADR 0093](../../docs/adr/0093-an-administrators-only-app-answers-every-user-through-a-relation-in-fga-and-a-lapsed-licence-deletes-the-conversations-that-carried-holidays.md#the-licence)).

## FGA tuples

Account writes each Account’s tuples, its links to the `coverage` of its Country and any Region, by which Account teams cover it ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)), its Account members’ roles, and its Owners’ and members’ App memberships to FGA from a tuple outbox by current state ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md), [ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)), defined in `app/data/account-tuples.server.ts`.

- **DB triggers enqueue** on inserts/updates to `accounts` (`owner_email`, `country`, `region`) and `account_members` (`email`, `roles`), so App writes, Email changes, the seed and hand-written SQL all enqueue. Archive and restore write no tuples, so an Archived Account keeps its links.
- **App memberships last while the email holds any matching Account or role**, Archived included, so handing one Account on keeps an Owner’s membership until their last goes. All grants for an email are written under one lock (`TupleSource`’s `grants` in `@poc/fga/server`).
- **A save drains after its commit and before publishing its Event**, so Worker, which clears its cached lists when it hears an Owner change, asks FGA once FGA has it. A failed drain is logged and the save still succeeds; `AccountOutboxSweep` (`db/sweep.ts`) and the migrator also drain. Draining clears the cached lists of the Author and of every email it touches. It can’t tell which other Account team members a change of Country or Region touches, so their lists can take 5 minutes to follow one.
- **Repairing drift**: `npm run fga:reconcile` ([docs/development/fga.md](../../docs/development/fga.md#repairing-drift)), over `@poc/account/tuples`.

## Account members

Account members and their Account roles live in `account_members` ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)), enforced in `app/data/accounts.server.ts`.

- **Domain check on add only**: a new member’s email must match the Owner’s domain (case-insensitively), whoever adds them; a later Owner change or Email change leaves existing members in place regardless of domain.
- **An Account team member can’t give a role to anyone in a team covering the Account**, themselves included, nor change a role such a member has; they may remove them ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)). A request’s writes go through `addMemberAs` and `changeMemberRolesAs`, which ask FGA live about both.
- **Changing the Owner to a member drops that member** in the same write; a replaced Owner doesn’t become a member. Taking away a member’s last role removes them.
- **A removed member’s row stays** with empty `roles`, because `account_app` may not delete; adding them again gives it roles.
- **Every member change is a Change to the Account** (`version` bumped, `edited` Change with `members` before/after, `Account changed` Event; [ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)). The seed (`db/seeded-accounts.ts`) adds its seeded members only when missing, with no Change or Event.

## Saving

- **Browser checks mirror the server’s schema** (`app/lib/account-checks.ts`), which stays the authority; `account-checks.test.ts` checks they agree. Change both together.
- **Toasts follow [the design system guide](../../docs/design-system.md#saving)**: the submitting frame shows the toast from each saving route’s `clientAction` (`toastSubmission` from `@poc/ui/react-router`, saying what `app/lib/account-toasts.ts` has) once the server action redirects, rather than watching the page load (which a fast load or slow device can skip).
- **A network failure or 5xx** returns `{ unsaved: true }` from `clientAction` so the page doesn’t reload from a server that may be down and what was typed stays intact (forms read invalid fields with `invalidIn(actionData)`).
- **An edit to an Account Archived since the form opened** redirects to its read-only page with an error toast. Archiving, or removing an Account member, that fails says so in its dialog, which stays open.

## Legal Entities

Account keeps a read-only Copy of Legal Entities (`legal_entity_copies`) from `poc.entities` ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)).

- **`receive` ignores Internal Legal Entities** (which belong to no Account) and applies Events with `applyToCopy` so older versions or repeats change nothing. Writing the Copy is no Change and nudges Account’s topic only when a row actually changed.
- **The seed** (`db/seeded-legal-entities.ts`) is a hand-kept Copy of Entities’ seeded Account-owned Legal Entities and must stay in sync with Entities’ own seed.

## Holidays

Account keeps a Copy of Holidays by **Country-year** (`holiday_country_years`) for an Account’s **Closures** and **Worked Holidays** ([ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)).

- **Snapshot replacement**: `AccountSubscriber` takes only `Holidays changed` and `Holidays announced` from `poc.holidays` (`infra/account.ts`) and replaces a Country-year whole only when `version` is higher ([ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md)). A Country-year is held once any snapshot arrives (even empty); rows are never deleted because `account_app` may not delete, and a purge’s shortened list arrives as an update ([ADR 0056](../../docs/adr/0056-holidays-purge-reaches-entities-copy-by-announcing-each-country-year-again.md)). Writing it is no Change and nudges nobody.
- **Filling it**: Holidays’ `npm run announce` ([Holidays’ README](../../external/holidays/README.md#refilling-the-copies)), on each stage after Account’s Copy deploys and whenever it’s stale (a `Holidays` Event in `AccountFailedEvents`). The seed writes none: locally it stays empty until Holidays announces onto your stage while the platform’s `npm run dev` runs.
- **Closures and Worked Holidays**: an Account has no Region, so it takes whole-Country Holidays only. Removing a Holiday adds a Worked Holiday on its Observed date (if any, else its date); one Closure or Worked Holiday per date, never both, stored in `account_closures` and `account_worked_holidays` (which `account_app` may delete from) under the Account’s row lock. Each change is a Change to the Account, and every Account Event carries both lists for Entities’ Copy of Accounts.

## Notes

- **Add-only**: `notes` refuses update and delete even to its owner. Its Author is a snapshot, so an Email change leaves it as written.
- **Not a Change**: `addNote` locks the Account `for share` inside `writeAndAnnounce`’s transaction so an Archive can’t slip in between its check and its insert, and emits `Account note added` (ids only, never the text) so `NudgeForwarder` revalidates other open pages.
- **The seed** adds fixed-id Notes to each seeded Account so a reseed adds none twice.

## Refilling Copies of Accounts

A Copy of Accounts fills only from Events announced after its subscriber exists, so an App that starts keeping one on a stage where Accounts already exist (Entities), or a Copy left stale by an Event in a failure queue, needs every Account announced again. `npm run announce` does that ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)): `app/data/announce.server.ts` reads every Account as `account_app` (Archived included) and puts one `Account announced` on the stage’s Bus for each, whole, at its current `version`, by System, 10 at a time. It writes nothing (no `version`, Change or outbox row).

- **Who acts on it**: see `@poc/events`’ [Account announced](../events/README.md#account-announced).
- **Safe to run again**: if `PutEvents` refuses some, it carries on, reports how many failed and exits non-zero.
- **When to run it**: once on each stage after Entities first deploys there, and whenever a Copy of Accounts is stale (an `Account` Event in `<App>FailedEvents`).
- **Deploy order on each stage**: deploy the platform first (Account’s subscriber hearing `poc.entities`), then deploy Entities so it creates its rule on the platform’s Bus ([ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)), then run `npm run announce`. Run before Entities’ rule exists, Events reach Worker and Home but not Entities.

Run under `sst shell` from the repository root:

1. **Locally**, on your own stage, once the platform’s `npm run dev` has run there:

   ```sh
   npx sst shell --stage <stage> -- npm run announce -w @poc/account
   ```

2. **On `qa` and production**, through Session Manager, since the cluster is private ([Reaching a deployed cluster](../../docs/development/databases.md#reaching-a-deployed-cluster)):
   1. Read Account’s host: `npx sst shell --stage <stage> -- printenv SST_RESOURCE_AccountDatabase` (connects as `account_app`).
   2. Forward a local port to that host through the stage’s NAT instance and leave it running.
   3. Announce through it (`PGHOST`/`PGPORT` point at the forward, keeping the link’s user and password; TLS isn’t verified since the certificate names the cluster’s host, not `localhost`):

      ```sh
      npx sst shell --stage <stage> -- env PGHOST=localhost PGPORT=15432 npm run announce -w @poc/account
      ```

## Tests

Route tests drive the real route modules with `createRoutesStub` against the test database, stubbing the root with `app/test/test-root.tsx` (whose Nudge button revalidates as a Nudge does). FGA comes from `@poc/fga/react-router.testing`’s `withFga` (Administrator by default; `app/test/fga.ts` for an Owner). `@poc/ui/react-router.testing`’s `withServer` runs a route’s `clientAction`, with a network failure or server error standing in for its server action where a test needs one, and `@poc/ui/testing` finds the toasts.
