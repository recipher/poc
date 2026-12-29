# @poc/account

The Account App: a React Router App, framed by the Shell at `/account/*`, that owns Accounts and their database, and keeps a Copy of Workers for each Account's Workers tab, a Copy of Entities' Legal Entities for its Legal Entities tab, and a Copy of Holidays' Country-years ([below](#holidays)). Its data goes through `app/data` (see `@poc/db`'s README), its Events through `@poc/events`, and its pages hear Nudges through `@poc/nudge`.

## When a User's email changes

An Account's `ownerEmail` is its **Owner**, the User it belongs to ([ADR 0017](../../docs/adr/0017-access-makes-owners-users-from-events.md)), so when a User confirms an Email change, Account moves their Accounts, and their memberships as an Account member, to the new email, even on another domain ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). `AccountSubscriber` hears Settings as well as Worker, and `receive` (`app/data/receive.server.ts`) hands `Email changed` to `moveEmail` (`app/data/accounts.server.ts`).

- **Every Account whose `ownerEmail`, trimmed and lowercased, is the Event's `from` moves**, Archived ones too, which stay Archived. Each move is Account's normal write by System, one Account to a transaction: a new `version`, an `edited` Change with the reason `Email change`, and `Account changed` in the outbox, drained to the Bus.
- **Repeats change nothing**: an Account no longer owned by `from` is left alone.
- **No clash**: an Owner may own any number of Accounts, so `to` already owning some is no obstacle. (Worker's move can clash: see its README.)
- **Nobody is told**: the Inbox tells nobody of a write by System, and Access finds the User for the new email already there.

## New Owner or Same person

Saving a changed Owner email (trimmed and lowercased) asks, in `@poc/ui`'s `OwnerChangeDialog`, whether it's a New Owner or the Same person at a new address ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)). The choice goes with the form as `ownerChange`.

- **Asked only where Settings offers the Email change**, and only of a User with `can_change_owner`: `@poc/auth`'s `emailChangeOffered` says where, from what `infra/email-change.ts` sets, as it does for Worker. Elsewhere there's no dialog, any choice is ignored, and saving makes a New Owner.
- **New Owner** is the save it always was: the email changes and `Account changed` goes out.
- **Same person** saves the other fields with the email as it was, and adds `Email change requested`, by the User, to the outbox in the same transaction (`editAccount`'s `samePerson`). Asking is no Change: with only the email changed, the Account, its `version` and its History stay as they were. The toast says where the link was sent; whether Settings starts the change, and when the Owner confirms, the Account doesn't hear.
- **Where it's offered, a changed email with no choice is a 400**, and without `can_change_owner` a 403, whatever was chosen.

## Who may use it

FGA decides, asked live as the request's User ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): `can_view` on `app:account`, which an Account Owner (`app:account#member`), an Account member (`app:account#account_member`) and Administrators have. Account is `gated` in `@poc/chrome`'s registry, so the Shell shows and frames it only to them, and a 404 to anyone else.

- **The gate**, the root's last middleware (`@poc/fga`'s `appGate`), asks before any loader or action runs, since a page, its data (`.data`, `?_routes=`) or an action can be asked for by address. A "no" is a 403 shown as `@poc/chrome`'s `NotPermitted` in place of any page, carrying the root loader's data so the frame wiring and Isolation's chrome still work. FGA's silence is a 503 shown as `FgaUnavailable`, never Not permitted. A stage without the `Fga` link answers every question with `FgaUnavailable`.
- **Loaders and actions still check the record.** An Account the User can't view is Not found (404) from every loader, each tab's included, never the gate's 403. Its page asks every action's relation in one BatchCheck (`app/lib/account-actions.server.ts`) and shows only what FGA allows: an Owner may Edit, an Administrator may also Archive, Restore and change the Owner.
- **Every change asks its relation again with `HIGHER_CONSISTENCY`**, so a former Owner can't act while FGA's reads lag. Refused, an Account the User can't view is a 404, an action they can't take a 403.
- **The list shows only the Accounts FGA says the User may see**, from ListObjects cached per User in `list_cache` ([ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)); an Administrator's is unfiltered. When FGA doesn't answer and nothing is cached, the list fails closed: no rows, no Add, an error and Try again.
- **A User who may see exactly one Account** (Archived included) goes straight to it, shown in `@poc/ui`'s `ProfileSplit` with no list, search, Add or way back. An Administrator always gets the list.
- **The Workers tab** shows with `can_view_workers` on the Account: its Owner, a Workforce manager or an Administrator, never a Payroll manager ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)). Without it the tab is hidden, and the Account's address goes to its Legal Entities tab.
- **The Workers tab's Add** is a `ShellLink` to Worker's `/workers/new?account=<id>`, shown with `can_add_worker` on the Account, so an Owner or a Workforce manager can always add a Worker from their Account.

## Tools

Account offers the Assistant its Tools from `/tools` and `/tools/<name>`, to the Shell's server with the credential alone ([`@poc/tools`' README](../tools/README.md), [ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)), as Worker does. They sit in `app/tools/`, one file each, and are handed the request's `AccountData` and asker, as a loader is. `npm run tool -w @poc/account` runs one by hand ([docs/development/local.md](../../docs/development/local.md#running-a-tool-by-hand)). `tools.json` and `examples.json` beside them are what the Assistant's live checks give the models, held true by `committed.test.ts` ([`@poc/tools`' README](../tools/README.md#what-an-app-commits-for-the-live-checks)).

- **`find_accounts`** searches and counts the Accounts the User may see by name or Owner's email, by the list's own `viewableAccounts` and `searchAccounts`: at most `listSize` a page (`@poc/tools`) with the exact total, each with its id and its Shell path as a link. Its filters are ones `searchAccounts` gained for it, and `archived` lists only the Archived, as Show archived does. It returns what a row of the list shows, the Owner's email included. It's where an Account's name becomes the id every other Tool and filter takes, Worker's `find_workers` included. Names and emails have no length limit, so a page of very long ones could pass the most the Shell takes, `@poc/tools`' `resultLimitBytes`: its test holds 80-character names and long emails to under it.
- **`get_account`** returns one Account by id to a User who may view it, through `findAccountAs`, which asks `can_view` on it as its page does: what its page's profile shows, its Owner's email included, its Account members with their Account roles as the page names them, and the Closures and Worked Holidays of one year of its Holidays tab, with its Shell path as a link.
  - **An Account the User may not view is refused** in the words of one there isn't, and a name in place of the id as invalid input (`@poc/tools`' `recordId`).
  - **It takes a year as well as the id**, the current one by default, as the Holidays tab does: a page of every year's Closures would hold only the oldest, so the model asks again for another year.
  - **Each of the three lists** holds at most `listSize` items beside its exact `total`.
  - **A Worked Holiday comes with the name of the Holiday it works**, from Account's Copy of Holidays, or none where no Holiday is taken on its date (`ownDays`, from the tab's own rows), so the Tool declares that it carries Holidays' data.
  - Its test holds a result with every list full, of 80-character names and long emails, to under `resultLimitBytes`.

## FGA tuples

Account writes each Account's tuples to FGA, its links to the `coverage` of its Country and any Region, by which Account teams cover it ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)), its Account members' roles on it, and its Owners' and members' membership of the Account App, from a tuple outbox by their current state ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md), [ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)), as Worker does. What a drain writes is `app/data/account-tuples.server.ts`'s `accountTuples`.

- **A trigger enqueues** on every insert into `accounts` and every update that changes `owner_email`, `country` or `region`, and another on every insert into `account_members` and every update that changes a member's `email` or `roles`, so the App's writes, an Email change's moves, the seed and hand-written SQL all enqueue. Archive and restore write no tuples, so an Archived Account keeps its links.
- **Each member's roles** are written as relations of the same name on the Account (`account:<id>#payroll_manager`, `#workforce_manager`), from the Account's members as they are now; a role taken away, or a removed member's, is deleted.
- **Membership lasts while the email owns any Account**, Archived included, so handing one Account on keeps an Owner's membership until their last goes. Likewise `app:account#account_member` lasts while the email is a member of any Account, `app:entities#payroll_manager` and `app:payroll#payroll_manager` while it's a Payroll manager of any Account, and `app:worker#workforce_manager` while it's a Workforce manager of any Account, Archived included. All are written under the same lock per email (`TupleSource`'s `grants`, in `@poc/fga/server`).
- **A save drains after its commit and before publishing its Event**, so Worker, which clears its cached lists when it hears an Owner change, asks FGA once FGA has it. A failed drain is logged and the save still succeeds; `AccountOutboxSweep` (`db/sweep.ts`) and the migrator also drain. The drain clears the cached lists of every email it touches, so an Owner change shows at once for both Owners. It can't tell which Account team members an Account's Country or Region touches, so their lists can take 5 minutes to follow a change to either.
- **Repairing drift** is the root's `npm run fga:reconcile` (docs/development/fga.md, "Repairing drift"), over the same source, exported as `@poc/account/tuples`.

## Account members

An Account’s Account members tab (`app/routes/account-members.tsx`) lists its **Account members** by email, each with their **Account roles** ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)). Membership is part of the Account, kept in `account_members` (one row per Account and email, its `roles` a `text[]` of `payroll_manager` and `workforce_manager`).

- **Reading** needs `can_view` on the Account, as every tab does, so its members see one another. **Adding, changing roles and removing** need `can_manage_members` (its Owner or an Administrator), asked again with `HIGHER_CONSISTENCY` by the action, and an Account that isn't Archived: there are no controls on an Archived one, and a change from a form opened before it was Archived is refused with an error toast.
- **The rules** are `addMember`'s, `changeMemberRoles`'s and `removeMember`'s (`app/data/accounts.server.ts`): a member's email is trimmed and lowercased; when they're added it must be on the Owner's domain, matched exactly, ignoring case, whoever adds them; the Owner can't be added, nor someone already a member. Taking away a member's last role removes them. A later change of Owner, or an Email change, leaves members in place, whatever their domain.
- **Changing the Owner to a member drops that member**, in the same write, and a replaced Owner doesn't become one.
- **A removed member's row stays**, holding no role, as `account_app` may not delete: nothing reads it as a member, and adding them again gives it roles.
- **The seed** makes Acme Construction's `paulagrant@recipher.co.uk` its Payroll manager and `wendycole@recipher.co.uk` its Workforce manager (`members` in `db/seeded-accounts.ts`), adding them only when they're missing, as no Change and with no Event; a change to them since is left alone. Their tuples come from the trigger.
- **Each change to the members is a Change to the Account**: it bumps its `version`, adds an `edited` Change holding `members` before and after, and announces `Account changed`, in one transaction. Every Account Event carries the Account's `members` as the write left them, so a change to them carries those before in its `before` ([ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)).

## Saving

- **The form's checks are the browser's copy of the server's schema** (`app/lib/account-checks.ts`), which stays the authority: the two share their messages, and `account-checks.test.ts` checks they agree. Change both together.
- **Toasts follow `@poc/ui`'s README**: the frame that submitted shows the toast, from each saving route's `clientAction` through `toastSubmission` (`app/lib/submission-toast.ts`), Account's own copy of Worker's. It says a save worked once the server action redirects, returned or thrown, rather than by the page watching itself load, which a fast load or a slow device can skip. Every form posts the record's `name`, hidden on Archive and restore, for the toast to name. Adding a Note says nothing when it works: the Note shows.
- **A network failure or a 5xx** on a save shows an error toast and leaves the page and what was typed as they were: each saving route's `clientAction` gives the page `{ unsaved: true }`, so nothing reloads from a server that may be down. That's why forms read invalid fields with `invalidIn(actionData)`.
- **An edit to an Account Archived since the form opened** leaves for its read-only page with an error toast; what was typed is lost, as an Archived Account is read-only.
- **The Archive dialog closes as it submits**, so a failure's toast isn't hidden behind it.

## Legal Entities

An Account's Legal Entities tab (`app/routes/account-legal-entities.tsx`) lists the Legal Entities that belong to it, read-only, from Account's Copy of the Legal Entities that Entities announces (ADR 0044).

- **The Copy** is `legal_entity_copies`. `AccountSubscriber` hears `poc.entities`, and `receive` applies each `Legal Entity added`, `changed`, `archived` and `restored` with `applyToCopy`, so an older version or a repeat changes nothing. It ignores Internal Legal Entities, which belong to no Account. Writing the Copy is no Change: nothing goes on the Account's History. Only when it changed a row does it nudge Account's topic with `{ kind: "legal-entity", id }`, as for a Worker.
- **The tab** shows anyone who can view the Account its Legal Entities, those in use by legal name, then the Archived, badged, paged by `legal-entities-page`. An Administrator's rows link into Entities with its list filtered to the Account (`?belongs-to=`), and below them "Add legal entity" opens Entities' Add for it, except on an Archived Account. It hears every `legal-entity` Nudge and refetches, so it updates while open.
- **The seed** writes a hand-kept Copy of Entities' 10 seeded Legal Entities that belong to Accounts (`db/seeded-legal-entities.ts`), which must match Entities' own seed.

## Holidays

Account keeps a **Copy** of Holidays by **Country-year**, as Entities does, for an Account's Holidays tab, where its **Closures** and **Worked Holidays** are edited ([ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)).

- **The Copy** is `holiday_country_years`, one row per Country-year: its `country`, `year`, `version` and `holidays`, the snapshot's list as it came (each Holiday's `name`, `date`, `observed` if it has one, and `regions`, none meaning the whole Country). `AccountSubscriber`'s rule takes Holidays' `Holidays changed` and `Holidays announced` from `poc.holidays`, and nothing else of Holidays' (`infra/account.ts`). `receive` applies each with `applyCountryYear` (`app/data/holiday-country-years.server.ts`), replacing the Country-year whole only when the snapshot's `version` is higher, so a duplicate or a late older one changes nothing ([ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md)).
- **Held** once any snapshot of it has arrived, empty or not. A Country-year with no row isn't held. Rows are never deleted: `account_app` may not, and a purge's shortened list is an update ([ADR 0056](../../docs/adr/0056-holidays-purge-reaches-entities-copy-by-announcing-each-country-year-again.md)).
- **Writing it is no Change** and nudges nobody.
- **Filling it**: Holidays' `npm run announce` (Holidays' README, "Refilling the Copies"), on each stage once the platform has deployed Account's Copy, and whenever it's stale (a `Holidays` Event in `AccountFailedEvents`). Holidays' purge reaches it as it reaches Entities'. The seed writes none: locally it stays empty until Holidays announces onto your stage while the platform's `npm run dev` runs.

### The Holidays tab

An Account's Holidays tab (`app/routes/account-holidays.tsx`, at `/accounts/:id/holidays` and `/holidays/<year>`) shows one year, the current one by default, styled like the Holidays App's page and Entities' Legal Entity's tab (`app/components/account-holidays.tsx`).

- **Its rows**, by date: its Country's whole-Country Holidays from the Copy (an Account has no Region), each with its Observed date if it has one; its Closures, badged "Closure", with their names; and its Worked Holidays. A worked Holiday stays listed, struck through and badged "Worked"; a Worked Holiday on a date no Holiday is taken (its Holiday since Removed, Dropped or moved in Holidays) shows by its date, as "No Holiday on this date". A Country-year the Copy doesn't hold says "No Holidays for {Country} {year} yet", above any Closures.
- **The year chooser** offers the years the Copy holds of its Country, those it has Closures or Worked Holidays in, this year and next.
- **Reading** needs `can_view` on the Account, as every tab does. **Add a Closure** (a date, past ones included, and an optional name), **Remove** on a Closure or a Holiday and **Restore** on a worked one need `can_edit`, asked again with `HIGHER_CONSISTENCY` by the action, and an Account that isn't Archived. Removing a Holiday adds a Worked Holiday on its Observed date, if it has one, else its date; Restore deletes it. There's no edit: rename a Closure by removing it and adding it again.
- **The rules** are the factory's (`addClosure`, `removeClosure`, `addWorkedHoliday`, `removeWorkedHoliday` in `app/data/accounts.server.ts`, reading through `app/data/account-days.server.ts`): one Closure and one Worked Holiday per date, never both on one date, each refused with a toast saying why. They're kept in `account_closures` and `account_worked_holidays`, which `account_app` may delete from, under the Account's row lock.
- **Each change is a Change to the Account**: it bumps its `version`, adds an `edited` Change holding `closures` or `workedHolidays` before and after, shown on the Changes tab, and announces `Account changed`, so its Owners get a Notification. Every Account Event, and `npm run announce`'s, carries both lists as the write left them, for Entities' Copy of Accounts.

## Notes

An Account's Notes tab (`app/routes/account-notes.tsx`) lists its **Notes** newest first, paged by `notes-page` as the Changes tab is by `changes-page`, with a form above them for a User who may add one.

- **Reading** needs `can_view` on the Account, as every tab does. **Adding** needs `can_edit`, asked again with `HIGHER_CONSISTENCY` by the action, and an Account that isn't Archived: there's no form on an Archived one, and a Note from a form opened before it was Archived is refused with an error toast.
- **A Note is add-only**: the factory (`listNotes`, `addNote`) has no update or delete, and the `notes` table refuses both, even to its owner. Its Author is a snapshot, so an Email change leaves it as written.
- **Adding one is not a Change**: it writes no History and leaves the Account's `version`, `updatedAt` and `updatedBy` alone. `addNote` runs in `writeAndAnnounce`'s transaction, which locks the Account `for share` so an Archive can't slip in between its check and its insert. In that transaction it adds an `Account note added` Event (ids only, never the text) to the outbox. `NudgeForwarder` turns it into an `account` Nudge, which the Account's page (`account.tsx`) hears for its own id, revalidating the Notes tab on other open pages.
- **Once added**, the page shows the first page of Notes, the new one on top, and the form starts again, empty. There's no toast: the Note at the top says it was kept.
- **The text** is trimmed, then 1 to 2,000 characters: `noteInput` (`app/data/account-input.server.ts`) is the authority, and `checkNote` (`app/lib/account-checks.ts`) its browser copy.
- **The seed** adds three Notes to each seeded Account, by its Owner, with ids fixed from the Account's, so a reseed adds none twice.

## Refilling Copies of Accounts

A **Copy** of Accounts fills only from the Events announced after its subscriber exists, so an App that starts keeping one on a stage where Accounts already exist (Entities), or a Copy left stale by an Event in a failure queue, needs every Account announced again. `npm run announce` does that ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)): `announceAccounts` (`app/data/announce.server.ts`) reads every Account as `account_app`, Archived ones included, and puts one `Account announced` on the stage's Bus for each, whole, at its current `version`, by System, 10 at a time. It writes nothing: no `version`, Change or outbox row.

- **Who acts on it**: the Apps that keep a Copy of Accounts, each receiver as `@poc/events`' [Account announced](../events/README.md#account-announced) says.
- **It's safe to run again.** If PutEvents refuses some, it carries on, then says how many it couldn't announce and exits non-zero: run it again.
- **When to run it**: once on each stage after Entities first deploys there, and whenever a Copy of Accounts is stale (an `Account` Event in `<App>FailedEvents`).
- **The order on each stage**: the platform deploys Account's side first (Account's subscriber hearing `poc.entities`, its Copy of Legal Entities and its tab), then Entities deploys and creates its rule on the platform's Bus ([ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)), then someone runs `npm run announce`. Run before Entities' rule exists, the Events reach Worker and Home but not Entities.

It runs under `sst shell`, which gives it the stage's `AccountDatabase` and `Bus` links and AWS credentials. Run it from the repository's root:

1. **Locally**, on your own stage, once the platform's `npm run dev` has run there: it reads your local `account` database and announces onto your stage's Bus.

   ```sh
   npx sst shell --stage <stage> -- npm run announce -w @poc/account
   ```

2. **On `qa` and production**, through Session Manager, since the cluster is private ([Reaching a deployed cluster](../../docs/development/databases.md#reaching-a-deployed-cluster)):
   1. Read Account's connection: `npx sst shell --stage <stage> -- printenv SST_RESOURCE_AccountDatabase` (its `host`; it connects as `account_app`, which may read Accounts).
   2. Forward a local port to that host through the stage's NAT instance, as `docs/development/databases.md` shows, and leave it running.
   3. Announce through it. `PGHOST` and `PGPORT` point it at the forward, keeping the link's user and password; the certificate names the cluster's host, not `localhost`, so TLS isn't verified:

      ```sh
      npx sst shell --stage <stage> -- env PGHOST=localhost PGPORT=15432 npm run announce -w @poc/account
      ```

It ends by saying how many Accounts it announced, and on which Bus.

## Tests

Route tests drive the real route modules with `createRoutesStub` against the test database, stubbing the root with `app/test/test-root.tsx`, which has a "Nudge" button that revalidates as a Nudge does. FGA comes from `@poc/fga/react-router.testing`'s `withFga`, an Administrator's unless given (`app/test/fga.ts` for an Owner's). `app/test/server-action.ts` stands a network failure or server error in for a route's server action.
