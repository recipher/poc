# Track

Track is the fourth **External App**: a React Router App the Shell frames at `/track`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)), as [Holidays](../holidays/README.md), [Entities](../entities/README.md) and [Time](../time/README.md) are. It's where each **Live** **Schedule** Entities plans is tracked as a **Pay run**, its **Milestones** moved through their **Milestone states** ([the glossary](../../docs/glossary/track.md)). Its Users are exactly Entities': an **Administrator**, an **Account Owner** and a **Payroll manager**, but not a **Worker** ([ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks.

**Two Sections**, the same for every role, under the App header "Track" with no action ([ADR 0096](../../docs/adr/0096-every-app-opens-with-an-app-header-matching-its-status-page.md)):

- **Pay runs**, at `/pay-runs`, Track's landing page: `/` opens it, keeping any search.
- **Pay groups**, at `/pay-groups`.

**Pay runs** lists every Pay run, each named by its Pay group and Legal Entity, with its Cycle kind, Pay date, **Pay run status**, Overdue badge and next open Milestone, under an Active and Historical switch (`?view=historical`), Active by default: Active by Pay date ascending, Historical, every Milestone Completed or Skipped, descending. A Pay run's page, at `/pay-runs/:payRunId`, heads it with its Pay group, Legal Entity, Account, Cycle kind, Pay period, Pay date and Schedule version, badged with its status and Overdue, above its Milestones tab, at the page's own address: its Milestones in order, each with its planned date, Overdue badge, Milestone state, completion, and its reason. An Administrator moves each through its state menu: Pending, In progress and Completed save at once, Blocked and Skipped ask for a reason in a dialog; each move, asked of FGA live, is an `edited` Change on the Milestone. An Administrator also sees its Notes tab, at `/pay-runs/:payRunId/notes`: an "Add note" box above the Pay run's Notes, newest first, each plain text with its Author and time. Notes are append-only, never edited or removed, and adding one is no Change. Only an Administrator may add one, asked of FGA live (`HIGHER_CONSISTENCY`), and to anyone else the tab doesn't show and its address is Not found. The Changes tab, at `/pay-runs/:payRunId/changes`, an Administrator's, shows the Pay run's History and its Milestones' as one, newest first. Status and Overdue are derived, never stored (`app/lib/pay-runs.ts`), Overdue by today's UTC date. Only an Administrator sees any Pay run: anyone else, and an Administrator before one arrives, sees "No pay runs to track yet.", and a Pay run's page is Not found to them. **Pay groups** says "No pay runs to track yet." to everyone. Track announces no Events, offers no Tools and sends no Notifications, though its Admission lists it with `tools`, as an App that serves none offers none.

**Finding Pay runs.** Above the list, filters kept in its address, so a reload or a shared link shows the same list (`app/lib/pay-run-filters.ts`): a search of Pay group and Legal Entity names (`q`), an Account (offered only to a User who sees more than one), Legal Entity, Operations team, Payroll provider, Cycle kind and Pay run status (`account`, `legal-entity`, `operations-team`, `payroll-provider`, `cycle`, `status`), Overdue only (`overdue=yes`) and Pay dates from and to (`from`, `to`, both included). Each Pay run's Operations team is its Legal Entity's, and its Payroll provider its Pay group's or else its Legal Entity's, worked out from the Copies as it's read, never kept, so a reassignment in Entities shows at once. The filters live in the data seam, `listPayRuns(filters)`, with what they can offer from `listPayRunFilterOptions()`, the records of the Pay runs the User may see. When they match nothing, the list says "No pay runs match." with a link to clear them; a User who sees no Pay run at all still sees "No pay runs to track yet.", however filtered.

**Where Pay runs come from.** `TrackSubscriber` hears Account's and Entities' Events on the platform's Bus (ADR 0043) through `TrackEvents`, a buffered queue with `TrackFailedEvents` as its dead-letter queue (`infra/subscriber.ts`, `db/subscriber.ts`), and hands each to `receive(db, event)` (`app/data/receive.server.ts`):

- Account, Legal Entity and Pay group Events fill Track's Copies, `account_copies`, `legal_entity_copies` and `pay_group_copies`, a higher `version` winning and nothing ever deleted, so a repeat or a late older version changes nothing.
- Operations team and Payroll provider Events fill `operations_team_copies` and `payroll_provider_copies` the same way, naming each Pay run's effective team and provider.
- `Schedule approved` and `Schedule announced` alike make a Pay run of a Live Schedule, unless Track holds one for its schedule key already: its Pay group's and Pay period's for a Regular cycle, its Supplementary cycle's and Pay period's for a Supplementary cycle, or its Off-cycle's. A Schedule delivered again changes nothing. The Pay run gets an id of Track's own, and its Milestones come in order, each Pending. It names its Pay group and cycles by Entities' ids with no foreign key, so a Schedule arriving before its Pay group or Legal Entity still lands, shown by its Pay group's id until the Copies catch up. Its History, and each Milestone's, starts with an `added` Change by System, under the record kinds `pay-run` and `pay-run-milestone`.

Every loader reads through Track's data, `createTrackData(db, { user, asker })` (`app/data/track.server.ts`), which the root's middleware sets on `trackDataContext` for the request's User, and which asks FGA, through the request's asker, whether they're an Administrator. When FGA doesn't answer, a page answers 503 with Try again, never Not found.

What every External App shares, its setup, running it, its database, its checks and its vendored `@poc/*`, is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Track's own.

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with `track` as its slug: its own SST app, `poc-track`, its deploy client, `poc-track-deploy`, and its FGA client, `track`, whose secrets are `FgaTrackClientId` and `FgaTrackClientSecret`. Its dev port is 5184.

The AWS resources a deploy creates are Track's server (the `Track` site's Lambda and its assets, in the platform's private subnets), its database (`TrackSecurityGroup`, `TrackCluster`, its database `trackdb`, `TrackMigrator` and its invocation, `TrackMigration`: [On deployed stages](../../docs/external-apps.md#on-deployed-stages)), its subscriber (`TrackSubscriber`, its queues `TrackEvents` and `TrackFailedEvents`, its rule on the platform's Bus and `TrackEventSourceMapping`) and, on `qa`, its certificate, DNS record and CloudFront distribution. In Auth0 it creates Track's client, its credentials and its enablement on the database connection. It has no outbox or sweep, so its row in the platform's `infra/writers.ts` holds only `TrackSubscriber`.

**The gate.** The root's last middleware, the vendored `appGate`, checks `can_view` on `app:track`, asked through Track's own read-only client, `TrackFga` (`app/lib/fga.server.ts`). The platform's model gives `app:track` the viewers of `app:entities` through one fixed tuple, `app:track#viewers_of@app:entities`, beside `app:track#platform@platform:poc`, so whoever may use Entities may use Track. There's no `tool_user` tuple, so `can_use_tools` on `app:track` is `can_view`. Anyone else sees Not permitted with "You don't have access to this in Track.", and when FGA doesn't answer, Track answers 503 with "Track couldn't check your access" and Try again, never a refusal. `/auth/*` goes through without asking.

## Running it

[Shell mode](../../docs/external-apps.md#shell-mode) and [Isolation](../../docs/external-apps.md#isolation) run as for every External App (`npm run dev:isolated`, at `http://track.poc.localhost:5184`). Who may use Track is then whoever may use Entities in FGA's `dev` store.

## Per stage

Every step is by hand: nothing deploys for you. On `qa` and production, first make Track's own clients, `poc-track-deploy` in the stage's Auth0 tenant ([The deploy client](../../docs/external-apps.md#the-deploy-client)) and the `track` client in the stage's Auth0 FGA store ([FGA](../../docs/external-apps.md#fga)), and set their five secrets for the stage. Then deploy the platform, from a commit with Track's Admission, which writes its fixed tuples, then Track. **Removing a stage** goes the other way: remove Track's stage before the platform's, since its cluster sits in the platform's subnets.

## The database

Track's database is laid out as [every External App's](../../docs/external-apps.md#the-database): its Copies, `pay_runs`, `pay_run_milestones` and `pay_run_notes`, and its `history`. Its seed (`db/seed.ts`) writes nothing: on a dev stage, Pay runs come from Entities' `npm run announce`. Track connects as `track_app`, which reads, inserts and updates what later migrations create, but never deletes or creates a table (`db/roles.test.ts`).

## Maintenance

Track honours Maintenance [as every External App does](../../docs/external-apps.md#maintenance): its server shows the maintenance page, and `TrackSubscriber` is paused, its Events waiting on `TrackEvents`.

## Checks

Run [every External App's checks](../../docs/external-apps.md#checks) from `external/track/`. A route test renders Track's pages through `app/test/render.tsx`'s `renderAt`, with what FGA grants the User and, as `db`, the test database Track's data reads. A data or receiver test fills Track through `receive` with the hand-made Events of `app/test/events.ts`, and reads it back through `app/test/data.ts`'s `trackDataOf`.

### e2e

Track's suite runs as [every External App's](../../docs/external-apps.md#e2e) does. Run it one run per machine: `npm run e2e` (`e2e/run.ts`) takes the lock the platform's `npm run e2e` takes, `poc-e2e.lock` in the OS's temp directory, and stops at once, saying whose run holds it, while another run does. Arguments after `--` go to Playwright.

- **Its servers**: the stub at `https://localhost:5387`, and Track at `http://track.poc.localhost:5386`.
- **Its database** is `track_e2e`, in the local container beside Track's dev one, which the global setup (`e2e/global-setup.ts`, running `e2e/database.ts`) drops, creates, migrates and seeds on every run. Playwright hands it to Track as `TrackDatabase` (`e2eConnection`).
- **Its FGA store** is `track-e2e`, in the local OpenFGA beside the platform's and the other External Apps'. `npm run e2e` runs `e2e/fga.ts` first, which makes it up to date with the platform's model and fixed tuples, empties it and seeds it with alice its only Administrator, then writes paula's tuples as Account's drain would, then writes its ids to git-ignored `e2e/.fga.json`. Run the suite through `npm run e2e`: Playwright alone fails without that file.
- **Its Users** (`users` in `e2e/config.ts`): `alice`, an Administrator, signs in by default; `paula`, a Payroll manager of Acme Construction, who views Entities and so Track; and `will`, with no tuples, as a Worker has none here, who is refused.
- **Its spec**, `e2e/tests/sign-in.spec.ts`: alice signs in, lands on Pay runs with Track in the Isolated sidebar, and signs out; paula sees Pay runs; will sees Not permitted.
