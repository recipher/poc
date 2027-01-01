# Entities

Entities is the second **External App**: a React Router App the Shell frames at `/entities`, built, checked and deployed on its own ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). It owns **Legal Entities** (both **Internal Legal Entities** and our Accounts’), **Pay groups**, **Payroll providers**, **Milestone sets**, **Schedules** and **Operations teams** ([the glossary](../../docs/glossary/entities.md)). Administrators manage it, and Payroll team members the Legal Entities their team operates ([ADR 0127](../../docs/adr/0127-payroll-team-members-manage-the-legal-entities-their-team-operates-which-entities-and-track-work-out.md)); Account Owners and Payroll managers read their Accounts’ part of it ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)), and Account team members that of the Accounts they cover ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)); and Payroll provider members read what their provider runs ([ADR 0110](../../docs/adr/0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md)). It announces its records through an outbox ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)), hears Accounts, Workers, Holidays and Working weeks from the Bus ([ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md), [ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md), [ADR 0122](../../docs/adr/0122-holidays-keeps-each-countrys-working-week-and-entities-and-time-hold-copies.md)), and offers four read-only [Tools](#tools).

What every External App shares — setup, running it, database, outbox, checks and vendored `@poc/*` — is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Entities’ own.

## Domain invariants

Routes live in `app/routes.ts` (Sections in `app/routes/sections.tsx`), and loaders/actions read and write through `createEntitiesData` (`app/data/legal-entities.server.ts`).

- **Legal Entities**: never change which Account they belong to. Registration numbers are unique per Country ignoring case and spaces (Archived included). Every Legal Entity has at least one open Pay group (enforced under row lock) and an Operations team (`operations_team_id` is nullable only for pre-Operations-teams rows, [ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). Archiving a Legal Entity or Pay group discards its Draft Schedules in the same transaction; restoring does not bring Drafts back.
- **Pay groups**: store only the Pay frequency and Pay date rule structure, never computed dates ([ADR 0049](../../docs/adr/0049-a-pay-group-stores-the-structure-of-its-pay-dates-and-schedules-calculates-them.md), [ADR 0090](../../docs/adr/0090-quarterly-half-yearly-and-annual-pay-periods-count-in-months-and-no-pay-date-rule-depends-on-another-cycle.md)). A Pay group never moves Legal Entities, follows its Legal Entity’s Payroll provider unless it names its own (`effectivePayrollProviderId`, [ADR 0050](../../docs/adr/0050-a-pay-group-follows-its-legal-entitys-payroll-provider-unless-it-names-its-own.md)), and follows its Pay frequency and kind’s default Milestone set unless it names its own.
- **Closures and Worked Holidays** ([ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)): a Party can never have both a Closure and a Worked Holiday on the same date (enforced under row lock). Legal Entity day writes announce `Legal Entity changed` (so Time can recount Workers’ days); Payroll provider day writes announce nothing. Account Closures/Worked Holidays arrive in Account Events and feed Schedules.
- **Payroll provider members and Overseas basis** ([ADR 0110](../../docs/adr/0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md), [ADR 0118](../../docs/adr/0118-files-go-to-a-payroll-provider-outside-the-uk-only-while-its-overseas-basis-is-in-force.md)):
  - External providers require member emails to match one of their listed domains (refusing our own domains); Internal providers require our own domains (`OWN_EMAIL_DOMAINS` in `infra/own-domains.ts`). Changing kind is refused while members exist; Archiving revokes FGA access immediately while keeping memberships (Restoring ends any already expired).
  - Memberships expire 6 months from start or renewal in UK time. `EntitiesDailyJob` (`db/daily-job.ts`, 00:10 UTC) expires overdue memberships, announces `Payroll provider memberships ending` (within 14 days, once per membership) and `Overseas basis review due` (30 and 7 days before review date, [ADR 0074](../../docs/adr/0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)), then drains both outboxes. Run locally with `npm run daily-job -- 2027-06-28`.
  - Overseas basis applies to non-UK providers, is in force through the end of its review date in UK time, and is cleared when the provider changes Country. Its `reference` and `note` never leave Entities (Events carry `{ country, reviewDate }` only).
- **Milestone sets**: versions are immutable (`never_change` trigger, [ADR 0052](../../docs/adr/0052-schedules-are-built-against-a-milestone-set-version-which-never-changes.md)); gaps are calendar days away from the Pay date ([ADR 0051](../../docs/adr/0051-a-milestones-gap-is-calendar-days-and-schedules-move-it-off-non-working-days-away-from-the-pay-date.md)). The default set for a Pay frequency and kind cannot be Archived. Off-cycle Milestone sets have `frequency` null (with a 31-day gap cap) and never cross with Pay group frequencies. Migrations seed all 18 defaults on every stage, production included.
- **Schedules** ([ADR 0057](../../docs/adr/0057-a-schedule-is-one-record-in-three-states-and-entities-app-may-delete-only-drafts.md), [ADR 0059](../../docs/adr/0059-a-schedule-copies-what-it-was-built-from-except-holidays.md)): a Schedule is `draft`, `live` or `superseded` (`schedules_guard` trigger allows `entities_app` to delete Drafts only). Drafts are recalculated on every list and approval; any mismatch with current inputs marks them **Out of date** and blocks approval. Holidays are read live from Entities’ Copy; Closures and Worked Holidays falling in a Schedule’s span are snapshotted into `schedules.parties`. Working weeks come from Entities’ Copy of Holidays’ Working weeks ([ADR 0122](../../docs/adr/0122-holidays-keeps-each-countrys-working-week-and-entities-and-time-hold-copies.md), [Holidays’ README](../holidays/README.md#working-weeks)).
- **Operations teams** ([ADR 0109](../../docs/adr/0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md)): each has one **Team kind** ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)), chosen when it’s added and never changed; the database takes a team added without one, as a server a deploy behind adds it, as a Payroll team. Only a **Payroll team** operates Legal Entities and has its members exchange files; an HR or Account team’s members reach the records it covers, and a Finance or Onboarding team’s gain nothing. The form offers, and the server takes from it, only `offeredTeamKinds` (`app/lib/operations-teams.ts`), though the data module adds a team of every kind. A team cannot be Archived while operating any Legal Entity (Archived included, enforced under lock). Members must be at `OWN_EMAIL_DOMAINS`; if `OWN_EMAIL_DOMAINS` is unset, member additions and External provider domains are refused and `Email changed` Events fail and retry rather than dropping memberships.
- **Bulk generations** (`app/data/bulk-generation*.server.ts`): each Cycle is generated in a transaction of its own that locks the Bulk generation’s row, then the Pay group’s, always in that order. A run writes only while the Bulk generation is running under the launch it was given, so a late or repeated one changes nothing. Shortly before its Lambda’s limit, counted from `launched_at`, it takes no other Cycle and marks the Bulk generation stopped. One still running at the limit counts as stopped wherever it’s read, and is marked so when its User next starts one or generates the rest. “Generate the rest” launches the same one again, for the Cycles with no outcome yet, and resets `launched_at`.

## Who sees what

`appGate` checks `can_view` on `app:entities` (Administrators, Account Owners via `viewer_app@app:account`, Payroll managers, Account team members, Payroll team members, and Payroll provider members). The Payroll Providers, Milestones and Operations Teams Sections, adding a Legal Entity and moving one to another Operations team are an Administrator’s alone. Every other write is for whoever manages the Legal Entity, asked live (`HIGHER_CONSISTENCY`).

- **Payroll team members** ([ADR 0127](../../docs/adr/0127-payroll-team-members-manage-the-legal-entities-their-team-operates-which-entities-and-track-work-out.md)): on the Legal Entities their teams operate now, they see and change what an Administrator does: details, Holidays, Pay groups, Supplementary cycles, Off-cycles, Schedules, History and Workers. `mayManageAs` (`app/data/legal-entity-access.server.ts`) is the one rule, an Administrator or whoever holds `can_manage_legal_entities` on the operating team, and `legalEntityManagedBy` is it in SQL, for the generate form and Bulk generations. A page or action calls `requireLegalEntityManager` or `requirePayGroupManager`, with `{ mutation: true }` to write. What a Bulk generation covers is settled as it starts; a member sees only those they started, without the results of Legal Entities they no longer manage, and generating the rest skips those. Being one gives no link to an Account, Worker, Payroll provider, Milestone set or Operations team they may not open. Extend `app/routes/payroll-team-member*.test.tsx` and `app/tools/payroll-team-member.test.ts` for any new page, tab, write or Tool.

- **Account Owners and Payroll managers** (`app/lib/legal-entity-access.server.ts`): read-only access to Legal Entities of Accounts they hold `can_view_legal_entities` on (cached in `list_cache`, cleared by Account Events), plus Internal Legal Entities employing their Accounts’ EOR workers (read live from `worker_copies` and confirmed by live Check, [ADR 0064](../../docs/adr/0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)). For an Employer of record, they see only its Workers tab (their own Accounts’ Workers) and Live Schedules of Pay groups holding their Workers. Workers only link to the Worker App when the caller holds `can_view_workers` on that Worker’s Account.
- **Account team members** ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)): what a Payroll manager sees, for the Accounts they cover, but no Workers, as they don’t hold `can_view_paid_workers`: `paidWorkersSeenAs` decides that for the Workers tab and `find_paid_workers` alike. An Employer of record opens for them at the Pay groups that pay those Accounts’ Workers, in place of its Workers tab, or beside it for someone who may see the Workers of another of its Accounts. Extend `app/routes/account-team-member.test.tsx` and `app/tools/account-team-member.test.ts` for anything new that names a Worker.
- **Payroll provider members** ([ADR 0110](../../docs/adr/0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md)): read-only access to Legal Entities and Pay groups their provider currently runs (`payGroupRunBy` SQL helper), so changing a Pay group’s provider revokes access immediately without writing tuples. Because they are external people, loaders must never leak Payroll provider names, Workers, Changes, Drafts, Superseded versions, Milestone sets, or Track links — extend `app/routes/payroll-provider-member.test.tsx` and `app/tools/payroll-provider-member.test.ts` for any new page, tab, field or Tool.

## Tools

Four read-only Tools (`app/tools/`, [The Assistant’s Tools](../../docs/external-apps.md#the-assistants-tools), [ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)): `find_legal_entities`, `get_legal_entity`, `find_paid_workers` and `find_pay_dates`. All share the pages’ visibility rules and never expose setup records (Payroll providers, Operations teams, Milestone sets, Working weeks, Drafts, Generations).

- **`find_paid_workers` vs `find_pay_dates` by Account**: `find_paid_workers` lists Workers who work for the Account (including Misassigned Workers paid by another Account’s Legal Entity), whereas `find_pay_dates` lists Pay dates of the Account’s Legal Entities and Employer-of-record Pay groups. To get a specific Worker’s Pay dates, query `find_pay_dates` by their Pay group.
- **`find_pay_dates`** declares `carriesHolidays` (moved-date explanations name Holidays) and accepts the User’s local `from` date within ±1 day of UTC (defaulting to UTC today).
- After changing a Tool, run `npx vitest run app/tools/committed.test.ts -u` and update `app/tools/examples.json`. Run by hand with `npm run tool` ([Running a Tool by hand](../../docs/development/local.md#running-a-tool-by-hand)).

## What Home reads

Home calls `GET /home` with Home’s credential via [`homeEndpoint`](../../packages/tools/README.md#what-home-reads) ([ADR 0107](../../docs/adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)) for Administrator Draft/Out-of-date counts (403 for non-Administrators). Returns 503 if `HomeCredential` is empty: redeploy Entities after the platform first publishes it.

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with slug `entities`, SST app `poc-entities`, deploy client `poc-entities-deploy`, FGA read client `entities` (`FgaEntitiesClientId`, `FgaEntitiesClientSecret`), and dev port 5182.

Entities also needs a second hand-made FGA client, `entities-writer` (write/delete tuples permission only), whose secrets `FgaEntitiesWriterClientId` and `FgaEntitiesWriterClientSecret` are read from `FGA_ENTITIES_WRITER_CLIENT_ID` and `FGA_ENTITIES_WRITER_CLIENT_SECRET`. Beyond the shared resources, Entities deploys `EntitiesSubscriber`, `EntitiesOutboxSweep` (drains both Event and tuple outboxes), `EntitiesDailyJob`, and `EntitiesBulkGeneration`, which the site invokes. In Isolation a Bulk generation runs in the server process instead.

## Per stage

1. Deploy **the platform** first (publishing SSM links, FGA, network, and credential public keys).
2. Deploy **Entities** (`npm run dev` on a personal stage, `npm run deploy:qa` on `qa`, with all seven secrets set). Redeploy once the MCP gateway’s public key is first published.
3. Run **Account’s** and **Worker’s** `npm run announce` to fill Entities’ Copies of Accounts and Workers.
4. Run **Entities’** `npm run announce` to fill Worker’s, Account’s, Time’s and Track’s Copies ([below](#refilling-copies-of-entities-records)).

**Removing a stage**: remove Entities before the platform (cluster sits in platform subnets, rule sits on platform Bus).

## The database

Laid out as [every External App’s](../../docs/external-apps.md#the-database) (see `db/types.ts` and `db/migrations/`).

- **Role & triggers**: `entities_app` deletes only from `outbox`, `tuple_outbox`, and Draft `schedules`/`schedule_dates`. Triggers enforce immutability on Milestone set versions/Milestones/Generations (`never_change`) and Schedule state transitions (`schedules_guard`).
- **Seed (`db/seed.ts`)**: runs on non-production stages (production starts empty except migration-seeded default Milestone sets). Keeps hand-synced Copies of platform Accounts (`db/seeded-accounts.ts`) and exported HolidayAPI fixtures (`db/seeded-holiday-country-years.ts`, intentionally omitting Portugal next year so a Schedule skips periods; `seeded-holiday-country-years.test.ts` fails when it no longer covers the next two years: [export it again](../holidays/README.md#exporting-the-seeds-holidays)). Nobody seeded may cover 1,000 records or more, where the local FGA’s lists stop.

## Events

- **Announced (`poc.entities`, through outbox)**: Legal Entities (including Closures, Worked Holidays, `operationsTeamId`, `payrollProviderId`), Pay groups, Operations teams (with members), Payroll providers (with members and `{ country, reviewDate }` Overseas basis), Supplementary cycles, Off-cycles, and Live Schedules (`Schedule approved`, carrying `supersededScheduleId`). `Bulk generation ended` goes out each time one finishes or stops itself, for the Inbox to tell whoever started it; one that was cut off or couldn’t be launched announces nothing. Milestone sets and Draft/Superseded Schedules announce nothing. The `Bus` link is held only by the site, migrator, sweep, daily job, subscriber and Bulk generation’s Lambda.
- **Heard (`EntitiesSubscriber`)**: `poc.account` (updates `account_copies` including Closures/Worked Holidays, clears `list_cache` for affected Owners/members), `poc.worker` (`worker_copies`), `poc.holidays` (`holiday_country_years`, `working_week_copies`), and `poc.settings` (`Email changed` updates/ends team and provider memberships). Runs with `maximumConcurrency: 2` and a 30 s Lambda timeout because Holiday Syncs/announces burst hundreds of snapshots.
- **No Nudges**: Entities’ pages refetch on navigation rather than subscribing to Nudges.

## FGA tuples

Entities writes Operations team and Payroll provider tuples from a `tuple_outbox` by current state ([ADR 0034](../../docs/adr/0034-each-app-writes-its-records-tuples-from-an-outbox-by-their-current-state.md), [ADR 0109](../../docs/adr/0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md), [ADR 0110](../../docs/adr/0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md)) via `entitiesTuples` (`app/data/entities-tuples.server.ts`) and the `EntitiesFgaWriter` link (`entities-writer` client).

- **What an HR or Account team covers** ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)): one link, `hr_team` or `account_team`, on its Region’s `coverage` object if it has one, or else its Country’s (`teamCoverage`), deleted while the team is Archived. Its members are `hr_team_member` on `app:worker`, or `account_team_member` on `app:account` and `app:entities`, while they’re in any team of that kind that isn’t Archived; Time and Track follow by `viewers_of`. A Payroll team’s members are `operations_member` on `app:files`, `app:entities` and `app:track`, even while it’s Archived. The records’ own links are Worker’s and Account’s to write.
- Database triggers enqueue on every team/provider insert, member change, Payroll provider Archive/Restore, and an HR or Account team’s Archive, Restore or change of Country or Region, naming its old link and its new (so App writes, Email changes, seed and manual SQL all enqueue).
- Writes drain `tuple_outbox` **before** publishing Events so downstream subscribers see up-to-date FGA; `EntitiesOutboxSweep`, `EntitiesDailyJob`, migrator, `db:migrate` and `db:seed` also drain.
- **Reconciling by hand**: the platform’s `npm run fga:reconcile` does not cover Entities. To write every team’s and provider’s tuples again on a stage ([Running a script against a stage](../../docs/external-apps.md#running-a-script-against-a-stage)), once no server from before a deploy is left to drain them, run:

  ```sql
  insert into tuple_outbox (record_id, before, after)
  select
    team.id,
    jsonb_build_object(
      'type', 'operations_team', 'members', '[]'::jsonb, 'kind', team.kind,
      'country', place.code, 'region', null, 'archived', false
    ),
    '{"type": "operations_team", "members": []}'
  from operations_teams as team
  cross join lateral (
    select team.country as code
    union select team.region
    union select state ->> field
    from history
    cross join lateral (values (before), (after)) as states (state)
    cross join (values ('country'), ('region')) as fields (field)
    where record_kind = 'operations-team' and record_id = team.id
  ) as place
  where place.code is not null;
  insert into tuple_outbox (record_id, after) select id, '{"type": "payroll_provider", "members": []}' from payroll_providers;
  ```

  Then wait for the next write or sweep. It writes missing tuples, and deletes an HR or Account team’s link to any Country or Region in its History that it no longer covers (all of them, for an Archived team). Running it again changes nothing. It reads nothing from FGA, so it doesn’t find other stray tuples, or a link to a place the team’s History never held.

## Refilling Copies of Entities’ records

`npm run announce` (`db/announce-script.ts`, [ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)) publishes `… announced` Events for every Legal Entity, Pay group, Operations team, Payroll provider, Supplementary cycle, Off-cycle (Archived included) and every Live Schedule, 10 at a time as `entities_app`, writing nothing.

- Pass `-- --schedules-from YYYY-MM-DD` to announce only Live Schedules with Pay dates on or after that day (all other records still announce).
- Safe to re-run; exits non-zero if any `PutEvents` batch fails. Run [against a stage](../../docs/external-apps.md#running-a-script-against-a-stage) from `external/entities/`.

## Maintenance

Honours Maintenance [as every External App does](../../docs/external-apps.md#maintenance): pages return 503, `EntitiesSubscriber` pauses, and `EntitiesOutboxSweep` and `EntitiesDailyJob` skip their runs. `EntitiesBulkGeneration` [doesn’t read the switch](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md).

## Checks

Run [every External App’s checks](../../docs/external-apps.md#checks) from `external/entities/`.

### e2e

Runs as [every External App’s](../../docs/external-apps.md#e2e) does (Isolation only; links no Bus, so writes log publish failures):

- **Servers**: stub at `https://localhost:5383`, Entities at `http://entities.poc.localhost:5382`.
- **Database and FGA**: `entities_e2e` (global setup Archives Cobalt Facilities’ Copy via `receive`), `entities-e2e` (`alice` Admin, `paula` Payroll manager of Acme Construction, whose links to its Country and Region are there for an Account team to cover, `bob` neither). Operations team member domains require `example.com`; the seeded members, `helen` of the UK HR Team and `adam` of the UK Account Team, never sign in.
