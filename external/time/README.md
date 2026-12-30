# Time

Time is the third **External App**: a React Router App the Shell frames at `/time`, built, checked and deployed on its own ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). It owns **Workers’** Leave, Absence, **Policies**, **Entitlements** (Yearly additions and Adjustments), **Working patterns** and **Timesheets** ([the glossary](../../docs/glossary/time.md)). Its Users are Worker’s — **Worker**, **Account Owner**, **Workforce manager**, **HR team member** ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)) and **Administrator**, never a **Payroll manager** ([ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). It offers six [Tools](#tools) (five read-only and one that acts), updates open pages via [Nudges](#events-and-nudges), feeds Notifications to the Inbox ([ADR 0072](../../docs/adr/0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)), and runs daily Carry-over and Timesheet reminder jobs.

What every External App shares — setup, running it, database, outbox, checks and vendored `@poc/*` — is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Time’s own.

## Architecture and invariants

Routes live in `app/routes.ts` (Sections in `app/lib/sections.server.ts`: My time off, My timesheet, Team, Policies, Entitlements). **Balances and Entitlements are never stored** — they are computed on every read through `leaveYearFigures` (`app/data/leave-year-figures.server.ts`) from today’s Effective Policy, Start/Service/Leaving dates, Carry-overs, Yearly additions, Adjustments, and counted Time off days ([ADR 0069](../../docs/adr/0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md)).

- **Today**: read once per request in root middleware (`app/lib/today.server.ts`) as UTC date; `TIME_TODAY` (`YYYY-MM-DD`) overrides it on dev servers and e2e only and is ignored on deployed stages.
- **Policies and five layers** ([ADR 0070](../../docs/adr/0070-leave-and-absence-are-one-record-told-apart-by-their-types-family-and-settings.md), [ADR 0121](../../docs/adr/0121-a-region-policy-sits-below-its-country-and-an-account-policy-may-hide-it.md)): Default → Country → Region → Account (Country) → Account (Region), resolved by `stackOf` (`app/lib/effective-policy.ts`). An Account Policy may raise Timesheet (Off → Optional → Required) but never lower it, and cannot withdraw a Type. Each Type setting has one home in `app/lib/type-settings/`; dialogs save only their own `part` under Policy lock so concurrent edits to different parts don’t clobber each other. Policies, Adjustments and Yearly additions are never announced.
- **Setting a Policy up in one go** (`app/components/policy-setup/`): its page shows the Policy page’s own setting forms without their dialogs, through `PageFormContext`. However a setting is left, the action checks what’s typed (writing nothing) and it’s kept or refused; adding the Policy then makes every change in one transaction, or none. The page never loads again while it’s open, so if a layer above has since changed a Type’s unit, the setting, or adding the Policy, is refused. Its warning about changes not added covers the Shell’s navigation too, where the Shell asks instead of the page ([`@poc/frame`’s README](../../packages/frame/README.md#warning-before-the-shell-leaves-an-app)).
- **Calendar days and Day counts** ([ADR 0119](../../docs/adr/0119-a-type-in-calendar-days-says-which-days-count-and-only-days-entered-ever-do.md)): switching a Type into/out of calendar days or changing its Day count recounts open Leave years (and all Rolling period days), keeping closed years in the unit they closed in (`counted_until`). Previews (`preview-switch`, `preview-setup`) run the change inside a rolled-back transaction.
- **Leave years and Carry-overs** ([ADR 0073](../../docs/adr/0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md), [ADR 0085](../../docs/adr/0085-a-carry-over-keeps-protected-days-beyond-its-cap-each-with-the-use-by-date-it-began-with.md), [ADR 0088](../../docs/adr/0088-a-carry-over-rule-has-one-or-two-tiers-each-capped-pro-rata-and-kept-up-to-five-years.md), [ADR 0104](../../docs/adr/0104-a-workers-own-leave-year-is-twelve-months-worked-out-from-their-start-date.md), [ADR 0106](../../docs/adr/0106-when-a-leave-year-moves-closed-years-stay-and-the-one-after-them-is-cut-down.md)): moving a Leave year leaves closed years intact and cuts down the overlapping next year; correcting a Worker’s **Start date** redraws closed Start-date Leave years and re-fixes their Carry-overs. **Service date** affects Length of service Steps only ([ADR 0105](../../docs/adr/0105-a-leave-year-has-one-allowance-and-a-policy-chooses-which-year-a-step-counts-from.md)).
- **The whole first and last Leave years**: some Countries’ law gives a year’s leave whole to someone who joins or leaves partway through it, so a Type given upfront may too. [The glossary](../../docs/glossary/time.md#policies) says what a **Policy** may set, and under **Entitlement** what each stops cutting. A change to leavers’ applies at once, to those who have already left too, so before it’s saved Time warns whose Entitlements it changes. The warning never stops a save.
- **Yearly additions** ([ADR 0124](../../docs/adr/0124-time-holds-a-yearly-additions-amount-never-the-facts-behind-it-and-a-fixed-leave-year-keeps-its-own.md)): an amount that joins one Worker’s Allowance every Leave year, before anything cuts it, while they’re in its Country. `entitlementOf` (`app/lib/balances.ts`) requires them, so no caller can leave them out. A closed Leave year reads those its Carry-over copied (`carry_over_yearly_additions`), never the live ones (`yearly_additions`). `app/data/yearly-additions.server.ts` reads and writes both. An Administrator gives one from a cell in Entitlements, beside Adjusting it (`app/data/making-yearly-additions.server.ts`): to a Type counted per Leave year for a Worker in use, for the Country they’re in, from this Leave year or a later one. They must choose its last Leave year or no end, as nothing is filled in. The dialog shows what the Entitlement comes to by making it inside a rolled-back transaction (`preview-yearly-addition`), and lists the Type’s Adjustments without ever refusing for them. The Section lists those made, and says why any doesn’t count now. From there an Administrator changes or ends one, or stops one made by mistake (`app/data/changing-yearly-additions.server.ts`), and opens its History. It keeps its Unit, Type and Country, so it can still be ended while neither counts for the Worker; an Archived Worker’s can’t be changed. A save made from a version that’s no longer the latest is refused. A change never reaches a Leave year that had ended by the day it’s made, Carry-over or not: each keeps what the addition was (`yearly_additions_before`), and `yearlyAdditionsIn` reads those years by it.
- **Leave taken only from the next Leave year** ([ADR 0125](../../docs/adr/0125-leave-taken-only-from-the-next-leave-year-passes-as-carry-over-and-taking-it-early-is-shown-never-refused.md)): `canBeTaken: "nextYear"` on a Type earned by Accrual (`isTakenNextYear`). `keptForNextYear` (`app/lib/for-next-year.ts`) moves the Allowance part out of `entitlement.days` into `entitlement.forNextYear`, except from the Leaving date on and as the year closes, so `days` is always what can be used. It passes on through the ordinary Carry-over, which stores the choice (`carry_overs.taken_next_year`). `entryRefusal` (`app/data/policy-layers.server.ts`) refuses any Policy write that would leave such a Type, there or in a layer below, without an uncapped Tier of 12 months or more. A change to the choice applies to the whole open Leave year, so before it’s saved Time names the **Workers** whose **Balances** it changes (`takenEffects`, `app/data/taken-effects.server.ts`), in the same warning as leavers’. It never stops a save either. The next Leave year's Balance counts what this one is expected to carry: `expectedCarryOver` (`app/lib/expected-carry-over.ts`) fills it as `makeCarryOvers` would the day after the year ends, as a `CarryOver` marked `expected`, never stored and never beside a fixed one, and every text that names it says so. For such a Type, protecting Time off keeps the days carried in that would lapse on the year's last day, not the year's own ([ADR 0085](../../docs/adr/0085-a-carry-over-keeps-protected-days-beyond-its-cap-each-with-the-use-by-date-it-began-with.md)): `lapsingToProtect` (`app/lib/protected-days.ts`) counts them for `fillCarryOver`, wherever a Carry-over is made, fixed again or expected, and `withLapsingProtected` marks them `protected` in a Balance's uses, off its Lapse, which the forecast, the texts and the reminders read. A Leave year after the next has `notKnownUntil` instead, no figure and no warning. `leaveYearFigures` reads this year's Time off for it, even where only the next is asked for.
- **Time off, Arrivals, Occasions, Rolling periods** ([ADR 0066](../../docs/adr/0066-time-stores-each-counted-working-day-and-never-recounts-a-day-gone.md), [ADR 0067](../../docs/adr/0067-no-overlap-is-kept-by-an-exclusion-constraint-and-open-absence-by-a-per-worker-lock.md), [ADR 0083](../../docs/adr/0083-an-arrival-fixes-each-types-per-arrival-setting-on-its-first-time-off.md), [ADR 0103](../../docs/adr/0103-an-occasion-fixes-its-setting-when-made-and-a-rolling-period-stores-nothing.md)): writes take a per-Worker advisory lock and route post-write side effects through `app/data/time-off-change.server.ts`. Nobody decides their own request or keeps their own Timesheet/Working pattern as Approver ([ADR 0071](../../docs/adr/0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)). Arrivals and Occasions fix their settings on first use and are **strictly private** to the Worker and their Approvers — never carried on Events, Notifications, who’s off, clashes, or exports. Rolling periods store nothing and compute on read.
- **Timesheets and exports** ([ADR 0075](../../docs/adr/0075-a-timesheet-requirement-applies-from-a-date-the-one-dated-setting-on-a-policy.md), [ADR 0076](../../docs/adr/0076-whether-a-day-needs-a-timesheet-record-is-worked-out-when-read-from-time-offs-dates.md), [ADR 0077](../../docs/adr/0077-a-stretch-is-wall-clock-time-on-the-day-it-starts-with-no-time-zone.md), [ADR 0080](../../docs/adr/0080-a-timesheet-correction-is-a-change-after-the-days-missing-line-with-a-reason-kept-in-history.md)): Stretches are wall-clock times with no time zone; Missing days are computed on read from 12:00 UTC the next day; editing a recorded day after that line is a **Correction** requiring a reason. CSV exports (`/timesheet-export`, at most one Account) are UTF-8 with BOM, CRLF, and prefix formula-leading cells with `'`.
- **Working days and Recounts** ([ADR 0078](../../docs/adr/0078-a-policy-makes-a-workers-holidays-fixed-or-floating-and-floating-ones-join-one-types-entitlement.md), [ADR 0082](../../docs/adr/0082-a-workers-working-days-take-their-legal-entitys-closures-and-worked-holidays-not-their-accounts.md)): a Worker’s Working days use their Working pattern (or Country Working week), minus Country/Region Holidays (unless Floating) and their Pay group’s Legal Entity’s Closures, plus its Worked Holidays only when its Country matches the Worker’s. Account Closures/Worked Holidays are stored in Copies but **never counted**. When a Copy or Policy change alters Working days, the transaction (1) writes Open Absence up to today under the old calendar, (2) applies the change, and (3) recounts future Standing Time off (`app/data/recount.server.ts`). Only two Recounts touch days gone: Working pattern changes and Calendar days unit/Day count switches. Archiving a Worker cancels their Requested Time off.

### Writing a Country or Region template

Templates live in `app/lib/country-templates/countries/` and `regions/` ([ADR 0120](../../docs/adr/0120-a-country-template-is-adopted-by-an-administrator-and-never-changes-a-policy.md)). Every figure must come from a primary source opened and read (never memory or search snippets), with workaround reasons ordered first in `cannotHold` (`workaround-reasons.test.ts`), nobody who leaves cut below what the law gives (`leavers.test.ts`: every template gives leavers the whole last Leave year or is listed there as one whose law gives a share, a Region’s judged as laid over its Country’s, which it inherits the setting from unless it sets its own, “off” included), an Adjustment asked for only where a [Yearly addition](../../docs/glossary/time.md) can’t do it (`yearly-additions-asked-for.test.ts`), and `lawAsOf` consistent across templates (`law-as-of.test.ts`).

After adding or changing a template:

1. Run `npm run templates:record` (writes version fingerprints to `recorded/`).
2. Run `npm run templates:report` (updates [docs/research/country-leave.md](../../docs/research/country-leave.md)).
3. Commit the generated files with the template.

**Versioning**: bump `version` whenever any merged template changes (even note wording — only a source’s `checked` date may change without bumping), copying the prior file to `earlier/<code-version>.ts` and listing it in `earlier/index.ts`. Wording shared only by those is in `earlier/notes.ts`. `versions.test.ts` and `report.test.ts` enforce this.

### Background jobs and local scripts

- **`TimeCarryOverJob`** (`db/carry-over-job.ts`, 00:05 UTC on deployed stages): closes ended Leave years, sends `Carry-over expiring` (28 days before lapse) and `Requirement not yet booked` (28 days before last start / last fit, [ADR 0074](../../docs/adr/0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)), and drains the outbox. Run locally with `npm run carry-over` (`TIME_TODAY=2026-06-15 npm run db:reset && TIME_TODAY=2026-06-15 npm run carry-over` closes Aoife Byrne’s year and reminds Sanne Visser).
- **`TimeTimesheetReminderJob`** (`db/timesheet-reminder-job.ts`, 12:05 UTC on deployed stages): sends `Timesheet missing` once per Missing day in the last 7 days ([ADR 0079](../../docs/adr/0079-a-timesheet-reminder-is-sent-once-per-missing-day-kept-in-a-table-of-reminders-sent.md)). Run locally with `npm run timesheet-reminders`.

## Tools

Time offers six Tools (`app/tools/`, [The Assistant’s Tools](../../docs/external-apps.md#the-assistants-tools)): five read-only (`get_my_time_off`, `get_my_working_days`, `find_team_leave`, `find_leave_requests`, `get_worker_leave`, also available to External agents via the MCP gateway, [ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)) and one acting Tool (`request_leave`, Shell-only — refused to the gateway credential, [ADR 0094](../../docs/adr/0094-an-action-is-proposed-by-its-app-held-by-the-shell-and-done-once-on-the-users-confirm.md)).

- **Privacy invariants**:
  - The three Approver Tools strip Absence and Arrival leave byte-for-byte (enforced by tests) so nothing can be inferred from what’s missing.
  - Occasion Case/reason is never given to anyone (not even the Worker), and no field/note uses the words “Occasion” or “Case”.
  - `find_team_leave` and `find_leave_requests` run a live FGA BatchCheck to exclude the User’s own Worker even when `worker_copies` lags an Owner change.
- **`request_leave`**: proposes by running the real write inside a rolled-back transaction under Worker lock, returning the exact form summary and a fingerprint hash; Confirm re-checks the fingerprint inside the committing transaction and enforces idempotency via `tool_keys` ([The keys table](../../packages/tools/README.md#the-keys-table)). Refuses Absence, Arrival, and Occasion Types. Declares `carriesHolidays` (as does `get_my_working_days`).
- **User’s today & size limits**: read Tools accept the User’s local `today` within ±1 day of UTC (`request_leave` always writes on UTC today). Long Worker/Type names are byte-truncated (`app/tools/lists.ts`) so full pages stay within the Shell’s result limit.
- After changing a Tool, run `npx vitest run app/tools/committed.test.ts -u` and update `app/tools/examples.json`. Run by hand with `npm run tool` (honours `TIME_TODAY`).

## What Home shows

Home calls `GET /home` with [Home’s credential](../../packages/auth/README.md#homes-credential) via [`homeEndpoint`](../../packages/tools/README.md#what-home-reads) ([ADR 0107](../../docs/adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)), returning `@poc/tools/time-home` (`worker` and `manager` summaries, filtered by `?account=<id>` for `manager`, and `covered`, of the Workers the User’s HR teams cover, given only for `?covered`). `covered` has everyone they cover in Who’s off but calls for attention for the Unallocated alone, as Team lists them at `/team?account=unallocated`. Because `worker.comingUp` includes Holiday names, Home caches none of it.

## Setup and running it

Set up as [every External App is](../../docs/external-apps.md#setup), with slug `time`, SST app `poc-time`, deploy client `poc-time-deploy`, FGA client `time` (`FgaTimeClientId`, `FgaTimeClientSecret`), and dev port 5183. Beyond the shared resources, Time links server-side Nudge links (`Realtime`, `Nudges`, `NudgesSecret`), deploys `TimeSubscriber`, `TimeOutboxSweep`, and (off `sst dev`) `TimeCarryOverJob` and `TimeTimesheetReminderJob`. On deployed stages, the site Lambda uses a 30 s timeout so a paused Aurora cluster has time to resume.

**The gate**: `app:time` inherits `app:worker` viewers via one fixed tuple (`app:time#viewers_of@app:worker`, [ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)).

[Shell mode](../../docs/external-apps.md#shell-mode) and [Isolation](../../docs/external-apps.md#isolation) run as for every External App. Under `sst dev` and Isolation, no scheduled jobs run (run `npm run carry-over` and `npm run timesheet-reminders` by hand), and Isolation receives no Events from other Apps.

## Events and Nudges

- **Heard (`TimeSubscriber`)**: `poc.worker`, `poc.account`, `poc.entities`, `poc.holidays` (`maximumConcurrency: 2`). Does not hear `poc.settings` (Email changes arrive via Worker/Account Events). Worker, Account and Operations team Events clear affected `list_cache` entries (except `announced`); Holidays’ Working week Events are accepted from `poc.holidays` only ([ADR 0122](../../docs/adr/0122-holidays-keeps-each-countrys-working-week-and-entities-and-time-hold-copies.md)).
- **Announced (`poc.time`, through outbox)**: Types, Time off, Working patterns, Timesheet days, and reminders (`Carry-over expiring`, `Requirement not yet booked`, `Timesheet missing`; shapes in [`@poc/events`](../../packages/events/README.md#time-events)). Policies, Adjustments, Yearly additions, Carry-overs, Arrivals and Occasions are never announced. `npm run announce` publishes `Type announced` for Types only ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)).
- **Nudges** ([ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)): `NudgeForwarder` forwards `Time off added/changed` and `Timesheet day changed` onto `poc/<stage>/time`. The platform’s forwarder must deploy with `poc.time` in its rule first.

## Per stage

### Before the first deploy

On `qa` and production, create two FGA clients and set their secrets before deploying:

1. Time’s `poc-time-deploy` (Auth0) and `time` (FGA read-only), five secrets in `external/time/`.
2. The Inbox’s `inbox` FGA client (read-only, for `InboxSubscriber`’s ListUsers, [ADR 0072](../../docs/adr/0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)): set `FGA_INBOX_CLIENT_ID` and `FGA_INBOX_CLIENT_SECRET` in the platform’s `.env.<stage>` and run `npm run secrets:set -- --stage <stage>` from the repo root.

### The deploy order

1. **The platform** first: publishes SSM links (including Nudge links and credential keys), FGA model (`account_approver`, `can_manage_time`, `can_decide_time`), `NudgeForwarder` rule, `InboxFga` + Novu workflows, and `@poc/events` support for non-day units (`hours`, `calendarDays`), `Requirement not yet booked`, `stillToBook`, and `request_leave` Proposals. Older Inboxes/Homes refuse `hours` and `calendarDays`, so the platform must deploy before Time sends them.
2. **Entities**, from a commit whose Legal Entity Events carry Closures and Worked Holidays ([ADR 0082](../../docs/adr/0082-a-workers-working-days-take-their-legal-entitys-closures-and-worked-holidays-not-their-accounts.md)).
3. **Time**. Deploy a Time that keeps Service dates before a Worker App that offers the field (an older Time would record the higher version while dropping the Service date). Start no Policy’s Leave year by Start date until the Time supporting it is live.
4. **Holidays**, after the three above ([ADR 0122](../../docs/adr/0122-holidays-keeps-each-countrys-working-week-and-entities-and-time-hold-copies.md)): earlier Apps fail Working week Events from `poc.holidays`. On the first move, follow the checklist below.
5. **Announces**: Holidays’ `npm run announce` (Working weeks + Country-years), Entities’ `npm run announce` (Legal Entity Closures/Worked Holidays), and on a new stage Worker’s and Account’s `npm run announce`.

#### Moving the Working weeks to Holidays

The first time a stage moves Working weeks from Entities to Holidays ([ADR 0122](../../docs/adr/0122-holidays-keeps-each-countrys-working-week-and-entities-and-time-hold-copies.md)):

- [ ] **Deploy platform and Entities from a commit before `external/entities/db/migrations/2026122901_drop_working_weeks.ts`** (that migration drops the table an older Entities still reads). Deploy the drop only after the move is live.
- [ ] **From the start of Entities’ deploy, stop editing Working weeks in Entities** (its migration snapshots the table once while the old server still takes edits).
- [ ] **Before Time deploys, verify `poc-time-<stage>-TimeEvents` is empty** (`ApproximateNumberOfMessages` and `ApproximateNumberOfMessagesNotVisible` both `0`), so the old subscriber cannot lift a Working week above version 0 after Time’s migration resets it.
- [ ] **Before Holidays deploys, verify no row in Time’s `working_week_copies` has `version > 0`** (as cluster master via [NAT tunnel](../../docs/development/databases.md#reaching-a-deployed-cluster)); if any does, run `update working_week_copies set version = 0 where version > 0;` before deploying Holidays.

**Rollback warning**: do not roll Time back past parental leave while Workers have leave in weeks — an older Time’s Recounts would delete non-working days from week-based leave, and its Carry-over re-fix ignores Protected days.

**Removing a stage**: remove Time before the platform (cluster sits in platform subnets, rule sits on platform Bus).

## The database

Laid out as [every External App’s](../../docs/external-apps.md#the-database) (see `db/types.ts` and `db/migrations/`).

- **Extensions & triggers**: `btree_gist` backs the non-overlapping Standing Time off exclusion constraint (skipped when unavailable, e.g. PGlite during `npm run db:types`). Triggers enforce insert-only on Adjustments, fixed Arrival settings and the Yearly additions a Carry-over closed with, keep a Yearly addition’s Worker, Type and Country and what it was before each change, and prevent changing an Arrival/Occasion reference or Type Family. `time_app` deletes only from `outbox`, Policy Type settings/children, Working patterns, counted days, given-days, and Carry-overs reopened by a corrected Start date (`db/roles.test.ts`).
- **Seed (`db/seed.ts`)**: copies are hand-kept to match Account’s, Worker’s, Entities’ and Holidays’ seeds (local dev/Isolation/tests also seed Legal Entities, Pay groups and Working weeks at version 0/1; deployed stages rely on `npm run announce`). Off production, `db/seed-records.ts` and its sibling `db/seed-*.ts` modules seed demo Policies, Time off, Carry-overs, Timesheets, Working patterns, Country templates, calendar-day leave and Region Policies — each guarded so a reseed never clobbers manual changes.

### Seeded Steps

`db/seed-steps.ts` seeds Step Policies (Dominican Republic, Evergreen Maintenance in DR, South Korea) on Evergreen Maintenance’s Workers (impersonate Mei Tanaka), using Park Seo-yeon’s Service date (`2004-11-01`, matching `packages/worker/db/seed.ts`).

### Seeded Leave years by the Start date

`db/seed-leave-years.ts` seeds Start-date Leave years (Evergreen Maintenance in Japan, Austria, South Korea) on Evergreen Maintenance’s Workers, using Lukas Gruber’s Service date (`2001-10-15`, matching `packages/worker/db/seed.ts`).

### Seeded Yearly additions

`db/seed-yearly-additions.ts` seeds one each on Annual leave for Martín Pereira and Óscar Mejía, with no end, and for Jón Einarsson, whose last Leave year is the next.

## Maintenance

Honours Maintenance [as every External App does](../../docs/external-apps.md#maintenance): pages return 503, `TimeSubscriber` pauses, and `TimeOutboxSweep`, `TimeCarryOverJob` and `TimeTimesheetReminderJob` skip their runs.

## Checks

Run [every External App’s checks](../../docs/external-apps.md#checks) from `external/time/`. `vitest.setup.ts` mocks Nudge subscriptions.

### e2e

Runs as [every External App’s](../../docs/external-apps.md#e2e) does, taking `poc-e2e.lock` (one run per machine):

- **Servers & today**: stub at `https://localhost:5385`, Time at `http://time.poc.localhost:5384`, `TIME_TODAY=2026-06-15`.
- **Database, FGA, Bus/Nudges**: `time_e2e` (seeded without Country templates or Region Policies, plus fixture Workers in `e2e/database.ts`), `time-e2e` (`e2e/fga.ts` writes `e2e/.fga.json`), and a local MQTT broker on the stub at `/mqtt` (`e2e/nudges.ts`) exposing accepted Events at `GET /__test/events`.
- **Parallel isolation**: each spec in `e2e/tests/` mutates its own Worker/Policy; only `carry-over.spec.ts` runs the Carry-over job and only `timesheet-reminders.spec.ts` runs the Timesheet reminder job.
