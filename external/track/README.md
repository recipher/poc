# Track

Track is the fourth **External App**: a React Router App the Shell frames at `/track`, built, checked and deployed on its own ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). It tracks each **Live** **Schedule** Entities plans as a **Pay run**, moving its **Milestones** through their **Milestone states** ([the glossary](../../docs/glossary/track.md)). Its Users are Entities’: an **Administrator**, an **Account Owner**, a **Payroll manager** and an **Account team member**, and a **Payroll team**’s member through a tuple of their own ([The gate](#setup)), never a **Worker** ([ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). It offers two read-only [Tools](#tools), nudges open pages ([Nudges](#nudges)), and sends no Notifications.

What every External App shares — setup, running it, database, outbox, checks and vendored `@poc/*` — is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Track’s own.

## Behaviour and invariants

Routes live in `app/routes.ts` (pinned to `@poc/chrome`’s record pages by `app/routes.test.ts`, [ADR 0095](../../docs/adr/0095-the-record-pages-apps-link-to-in-each-other-are-listed-in-poc-chrome-beside-apps.md)), filters in `app/lib/pay-run-filters.ts`, and every loader reads through `createTrackData` (`app/data/track.server.ts`).

- **Which view opens** (`app/lib/pay-run-views.ts`): an address that names no view opens Progress, for every role, as does Track’s root, unless it has a filter only the List offers: then it opens the List, on its Active view. So Home’s Blocked and Overdue links open the List, and its plain and Account links Progress. A Pay run’s page shows beside the List whichever view it was opened from, and its way back returns to that view: on a phone the bar over it, and on a wide screen the Progress and List switch. The address holds a filter that’s only on or off as `?overdue` or, as Home links it, `?overdue=yes`: read both.
- **Status and Overdue are derived, never stored** (`app/lib/pay-runs.ts`), Overdue by today’s UTC date. Each Pay run’s effective Operations team and Payroll provider are also read live from Copies, so a reassignment in Entities shows at once.
- **Cancelled and Archived parents**: a Pay run whose Off-cycle is Archived in Entities, and which isn’t Completed, is **Cancelled** — historical, never Overdue, and every Milestone move refused until the Off-cycle is Restored, when it resumes as it was (its Notes stay open). An already-Completed Pay run stays Completed, badged Archived and locked. Under any other Archived parent a Pay run stays active and updatable with an Archived badge. Neither cancelling, resuming nor a badge writes a Change.
- **Notes** are append-only, never edited or removed, write no Change, and need a live check (`HIGHER_CONSISTENCY`) that the User may manage the Pay run’s Legal Entity.
- **Every save shows a toast**, worded in `app/lib/track-toasts.ts` and shown by the route’s `clientAction`. A Milestone’s move comes from a fetcher, whose answer of `null` is what says it’s saved. One that needs a reason comes from a dialog, which stays open and shows its own failure.
- **Schedule lookup**: `/track/schedules/:id` opens the Pay run holding that Schedule, for Apps like Entities that know the Schedule id but not Track’s Pay run id.

### Who sees what

Visibility lives in `app/data/pay-run-visibility.server.ts` ([ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md), [ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md), [ADR 0064](../../docs/adr/0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)):

- **Administrators** see and write everything.
- **Payroll team members** ([ADR 0127](../../docs/adr/0127-payroll-team-members-manage-the-legal-entities-their-team-operates-which-entities-and-track-work-out.md)) see and write what an Administrator does on the Pay runs, past ones included, of the Legal Entities their teams operate now, by Track’s Copy. `mayManageAs` is the one rule, shared by pages, actions and Tools: an Administrator, or whoever holds `can_manage_legal_entities` on the operating team. A Legal Entity with no team, or that Track’s Copies don’t hold yet, is an Administrator’s alone.
- **Account Owners, Payroll managers and Account team members** ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)) have read-only access to Pay runs of the Legal Entities of Accounts they hold `can_view_legal_entities` on (Archived parents included), and of Internal Legal Entity Pay groups where Track’s `worker_copies` holds a non-Archived Worker of one of those Accounts (Employer of record, [ADR 0108](../../docs/adr/0108-home-reads-copies-first-and-streams-only-what-another-app-must-work-out.md)).
- **Caching vs live checks**: lists use `list_cache` (5-minute TTL, cleared by Account and Operations team Events); individual Pay run and Pay group pages run a live FGA Check, and writes one with `HIGHER_CONSISTENCY`, so revocation takes effect on the next request. When FGA doesn’t answer (and no cached list exists), Track answers 503 with Try again, never Not found or an empty list.
- **Withheld fields**: Notes, Blocked and Skipped reasons, Authors, and History are for whoever manages the Pay run (`manages`), decided for each one, as a User may manage one and only view another. For anyone else they’re stripped in loaders, on pages and in Superseded snapshots, and the Notes and Changes tabs answer Not found.
- **The Account link** is shown only to someone who may open the Account, which a Payroll team member may not for being one (`accountViewable`).

### Where Pay runs come from

`TrackSubscriber` hears Account’s, Worker’s and Entities’ Events on the platform’s Bus ([ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)) through `TrackEvents` / `TrackFailedEvents` (`infra/subscriber.ts`, `db/subscriber.ts`) into `receive` (`app/data/receive.server.ts`):

- **Copies** (`account_copies`, `worker_copies`, `legal_entity_copies`, `pay_group_copies`, `supplementary_cycle_copies`, `off_cycle_copies`, `operations_team_copies`, `payroll_provider_copies`) apply by highest `version` and never delete. Account and Operations team Events (except `announced`) clear cached lists for affected Owners and members before and after.
- **Creating a Pay run**: `Schedule approved` and `Schedule announced` create a Pay run for a Live Schedule’s key (Pay group + Pay period, Supplementary cycle + Pay period, or Off-cycle) if Track doesn’t hold one yet. No foreign keys bind it to Copies, so a Schedule arriving ahead of its Pay group or Legal Entity still lands.
- **Supersession** (`receive-schedule.server.ts`): a higher Schedule version for an existing key supersedes the Pay run in place in one transaction, saving the prior state in `pay_run_versions` and keeping the Pay run’s id and Notes. New Milestones carry forward progress from at most one prior Milestone matched by: (1) Pay date side, (2) non-null role, (3) case-insensitive trimmed name. Unmatched new Milestones start Pending (reopening a Completed Pay run); unmatched old ones are marked `removed`, never deleted. A lower version arriving late leaves the Pay run unchanged and is recorded once as a plan-only snapshot (planned dates and Parties) with no Change. The same version arriving again only fills in the Parties of live Milestones that have none stored (`null`), by position, with no Change, `version` bump or Event.

## Tools

Track offers the Assistant and **External agents** ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)) two read-only Tools (`app/tools/`, [The Assistant’s Tools](../../docs/external-apps.md#the-assistants-tools)): `find_pay_runs` and `get_pay_run`. Both read through `createTrackData`, enforcing the same visibility and withheld fields as the pages.

- **Size limits**: `find_pay_runs` caps pages at `toolPageSize` (`app/tools/lists.ts`) and truncates names to 120 bytes; `get_pay_run` returns at most 30 live Milestones (`milestoneLimit`) with a `note` pointing to the page when truncated, so responses fit the Shell’s size limit.
- **Withheld fields**: for anyone who doesn’t manage the Pay run, `get_pay_run` omits Milestone reasons and completers and adds a `note` saying they’re withheld so a Blocked Milestone is never reported as having no reason.
- **Committed for live checks**: after changing a Tool, run `npx vitest run app/tools/committed.test.ts -u` and update `app/tools/examples.json`. Run by hand with `npm run tool` ([Running a Tool by hand](../../docs/development/local.md#running-a-tool-by-hand)).

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with slug `track`, SST app `poc-track`, deploy client `poc-track-deploy`, FGA client `track` (`FgaTrackClientId`, `FgaTrackClientSecret`), and dev port 5184.

Beyond the shared resources, Track deploys `TrackSubscriber` (`TrackEvents`, `TrackFailedEvents`), `TrackOutboxSweep` (both listed in the platform’s `infra/writers.ts`), and links the platform’s `Bus` (`events:PutEvents` only) and server-side Nudge links (`platformLinks({ nudges: true })`).

**The gate**: `app:track` inherits `app:entities` viewers via a fixed tuple (`app:track#viewers_of@app:entities`, [ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). That leaves out `operations_member`, so a Payroll team’s members need that relation written on `app:track` itself, by Entities. There is no `tool_user` tuple, so `can_use_tools` equals `can_view`.

## Running it

[Shell mode](../../docs/external-apps.md#shell-mode) and [Isolation](../../docs/external-apps.md#isolation) (`npm run dev:isolated`, `http://track.poc.localhost:5184`) run as for every External App. Who may use Track in Isolation is whoever may use Entities in FGA’s `dev` store.

## Per stage

On `qa` and production, create `poc-track-deploy` and the `track` FGA client and set their five secrets, then deploy the platform (from a commit with Track’s Admission and `poc.track` in `NudgeForwarder`’s rule) before deploying Track. **Removing a stage** goes the other way: remove Track before the platform, since its cluster sits in the platform’s subnets.

### One-off: fill in Parties

Pay runs Track took in before it stored Milestones’ Parties show none. Once per stage, after deploying a Track that stores them, an operator runs Entities’ `npm run announce` from `external/entities/` ([Running a script against a stage](../../docs/external-apps.md#running-a-script-against-a-stage)). It fills in only what’s missing, so running it again is safe. Superseded snapshots taken before then stay without Parties.

## The database

Laid out as [every External App’s](../../docs/external-apps.md#the-database) (see `db/types.ts` and `db/migrations/`). Its seed (`db/seed.ts`) writes nothing: on a dev stage, Pay runs come from Entities’ `npm run announce`. `track_app` never deletes or creates tables (`db/roles.test.ts`).

## Nudges

Open pages refetch via `@poc/nudge` ([ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)). Writes outbox `poc.track` Events (`Pay run added`, `Pay run changed`, `Milestone changed`, `Note added`), which the platform’s `NudgeForwarder` turns into `{ kind: "pay-run", id }` Nudges on `poc/<stage>/track`. The platform’s forwarder must be deployed with `poc.track` in its rule first, or Track’s pages hear nothing.

## Copies of Pay runs

`Pay run added`, `Pay run changed` and `Milestone changed` carry the Pay run whole (`app/data/pay-run-snapshot.server.ts`) for downstream Copies such as Home. **Every write affecting snapshot fields bumps `pay_runs.version` in the same transaction** — including Milestone moves/reason edits and Supplementary cycle or Off-cycle Archive/Restore — so `version` can climb without a Pay run Change. Overdue moves with the date, so each Copy computes it itself.

### Refilling Copies of Pay runs

`npm run announce` ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)) publishes one `Pay run announced` per Pay run (Completed and Cancelled included) at its current `version`, writing nothing and nudging no page. Run it [against a stage](../../docs/external-apps.md#running-a-script-against-a-stage) after both the platform’s Copy subscriber and all of Track’s Lambdas have finished deploying — never mid-deploy, or an older server moving a Milestone without bumping `version` could leave a Copy stale until the next change.

## Maintenance

Honours Maintenance [as every External App does](../../docs/external-apps.md#maintenance): pages return 503, `TrackOutboxSweep` skips, and `TrackSubscriber` is paused with Events waiting on `TrackEvents`.

## Checks

Run [every External App’s checks](../../docs/external-apps.md#checks) from `external/track/`.

### e2e

Runs as [every External App’s](../../docs/external-apps.md#e2e) does, taking the shared `poc-e2e.lock` (one run per machine; args after `--` go to Playwright).

- **Servers**: stub at `https://localhost:5387`, Track at `http://track.poc.localhost:5386`.
- **Database and FGA**: `track_e2e` (seeded with two Pay runs via `receive` in `e2e/global-setup.ts`) and `track-e2e` (`e2e/fga.ts` writes `e2e/.fga.json`, so run via `npm run e2e`, not Playwright directly).
- **Bus and Nudges** (`e2e/nudges.ts`): the stub accepts `PutEvents`, runs the vendored forwarder, publishes Nudges on a local MQTT broker at `/mqtt`, and exposes accepted Events at `GET /__test/events`.
- **Users** (`e2e/config.ts`): `alice` (Administrator, default), `paula` (Payroll manager of Acme Construction), `adam` (in an Account team that covers it), `will` (no tuples, refused).
