# Files

Files is the fifth **External App**: a React Router App the Shell frames at `/files`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)), as [Holidays](../holidays/README.md), [Entities](../entities/README.md), [Time](../time/README.md) and [Track](../track/README.md) are. It's where our **Operations teams** will exchange files with **Payroll providers**, **Accounts** and **Workers** ([the glossary](../../docs/glossary/files.md), ADRs 0109 to 0118). It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks.

**So far it's empty**: one page, at `/`, headed “Files”, that says “No transfers yet.” Behind it, Files keeps its Copies and the people who have used it. It holds no files, and has no storage, **Transfers**, **Tools**, **Notifications** or Nudges.

What every External App shares, its setup, running it, its database, its checks and its vendored `@poc/*`, is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Files' own.

## Where things are

- **Routes**: `app/routes.ts`, each a module in `app/routes/`.
- **The receiver**: `app/data/receive.server.ts` hands each Event on by its `source`, and does nothing else.
- **Copies**: `app/data/copies.server.ts`, and whose cached lists a change clears, `app/data/cached-lists.server.ts`.
- **People**: `app/data/people.server.ts`, called by the receiver and, through `app/lib/records-use.server.ts`, by the root's middleware.
- **The seed**: `db/seed.ts` runs one module for each area, so far `db/seed-copies.ts`, whose records are in `db/seeded-copies.ts`.

## Who may use it

The vendored `appGate`, in the root's middleware, checks `can_view` on `app:files`, asked through Files' own read-only client, `FilesFga` (`app/lib/fga.server.ts`). Only an **Administrator** may view it yet. Anyone else sees Not permitted with “You don’t have access to this in Files.”, and when FGA doesn't answer, Files answers 503 with “Files couldn’t check your access” and Try again, never a refusal. `/auth/*` goes through without asking.

## Copies

`FilesSubscriber` hears Worker's, Account's, Entities' and Settings' Events on the platform's Bus through `FilesEvents`, a buffered queue with `FilesFailedEvents` as its dead-letter queue ([Hearing the Bus](../../docs/external-apps.md#hearing-the-bus)), and hands each to `receive(db, event)`. Six Copies fill from them ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)), each with the record's id, `version` and whether it's **Archived**:

| Table                     | Copy of              | Holds                                                                              |
| ------------------------- | -------------------- | ---------------------------------------------------------------------------------- |
| `worker_copies`           | **Worker**           | name, email, Country, Account, Pay group                                           |
| `account_copies`          | **Account**          | name, Country, Owner's and members' emails                                         |
| `legal_entity_copies`     | **Legal Entity**     | legal name, Country, Account, Operations team, Payroll provider                    |
| `pay_group_copies`        | **Pay group**        | Legal Entity, its own Payroll provider if it names one                             |
| `payroll_provider_copies` | **Payroll provider** | name, kind, Country, members' emails, Overseas basis (its Country and review date) |
| `operations_team_copies`  | **Operations team**  | name, members' emails                                                              |

- **In version order**: a higher `version` wins and nothing is ever deleted, so a repeat or a late, older Event changes nothing. No Copy has a foreign key, as any may arrive before another.
- **An Event that names no members**, from a publisher a deploy behind, leaves those held. One that names no Overseas basis is kept as none, so a file is never sent on a basis nobody confirmed.
- **Emails are never asked who may open what**: FGA alone says that. They're kept, lowercased, to clear people's cached ListObjects answers (`list_cache`, [ADR 0035](../../docs/adr/0035-lists-filter-by-fgas-listobjects-answer-cached-per-user-in-the-apps-database.md)). A Worker, Account, Payroll provider or Operations team Event that changes its Copy clears the lists of everyone on it before and after, from the Copy and from the Event's `before`, in the same transaction. An `… announced` one clears nothing: it changes nobody, and a refill would send everyone back to FGA at once.

## People

`people` holds a row for each person who has used Files, by their Auth0 id, with their name and email now, so Files can reach someone whose record of a **Download**, say, holds an old email.

- **As they use Files**: once the App gate lets a request in, its User's row is added, or updated if their name or email differs. Nobody the gate refuses is kept.
- **On Settings' `Email changed`**: the row moves to the new email, and both emails' cached lists are cleared. It applies by when the change was confirmed, so a repeat or an older one changes nothing, and it adds nobody who hasn't used Files.
- **A Session from before an Email change**, on another device, still carries the old email, so using Files with the email a person was last moved from doesn't put it back.

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with `files` as its slug: its own SST app, `poc-files`. Its dev port is 5186. Two clients are made by hand:

- **Its Auth0 deploy client**, `poc-files-deploy`, on each Auth0 tenant ([The deploy client](../../docs/external-apps.md#the-deploy-client)). Its secrets are `Auth0Domain`, `Auth0ClientId` and `Auth0ClientSecret`.
- **Its FGA client**, `files`, on `qa`'s and production's stores, with only the “Read and query” permission ([FGA](../../docs/external-apps.md#fga)). Its secrets are `FgaFilesClientId` and `FgaFilesClientSecret`. Personal stages need none.

The AWS resources a deploy creates are Files' server (the `Files` site's Lambda and its assets, in the platform's private subnets), its database (`FilesSecurityGroup`, `FilesCluster`, its database `filesdb`, `FilesMigrator` and its invocation, `FilesMigration`: [On deployed stages](../../docs/external-apps.md#on-deployed-stages)), its subscriber (`FilesSubscriber`, its queues `FilesEvents` and `FilesFailedEvents`, its rule on the platform's Bus and `FilesEventSourceMapping`), its outbox's sweep, `FilesOutboxSweep`, their IAM roles and, on `qa`, its certificate, DNS record and CloudFront distribution. In Auth0 it creates Files' client, its credentials and its enablement on the database connection. The subscriber and the sweep make its row in the platform's `infra/writers.ts`.

The migrator and the sweep link the platform's Bus (`platformBus()`, `events:PutEvents` only). Nothing in Files announces an Event yet, so the outbox stays empty, and neither the server nor the subscriber links the Bus.

## Running it

[Shell mode](../../docs/external-apps.md#shell-mode) and [Isolation](../../docs/external-apps.md#isolation) run as for every External App (`npm run dev:isolated`, at `http://files.poc.localhost:5186`). Sign in as one of the `dev` store's Administrators.

## Per stage

Every step is by hand: nothing deploys for you.

1. Make both clients above, and set their five secrets for the stage.
2. Deploy the platform, from a commit with Files' Admission, then Files.
3. Once every one of Files' Lambdas is up, so it's listening, run Account's, Worker's and Entities' `npm run announce` on the stage ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)), which fill its Copies. Run one again whenever a Copy of its App's records is stale.

**Removing a stage** goes the other way: remove Files' stage before the platform's, since its cluster sits in the platform's subnets.

## The database

Files' database is laid out as [every External App's](../../docs/external-apps.md#the-database): its six Copies, its `list_cache`, `people` and its `outbox`. Files connects as `files_app`, which reads, inserts and updates, and deletes only from the outbox (`db/roles.test.ts`).

**Its seed** fills the Copies on a local database, and so for the tests, Isolation and e2e (`localSeed`). They're the Accounts, Legal Entities, Pay groups, Payroll providers and Operations teams the platform seeds, and seven of its Workers, so every kind of **Counterparty** is there:

- **Workers** in their Account's own Legal Entity, **EOR workers** in an Internal one, and Workers in none, with and without an Account.
- **Accounts** with a Legal Entity, and Cobalt Facilities, with none.
- **Payroll providers**, Internal and External, in the UK and outside it, named by a Legal Entity, by a Pay group alone or by neither.

They go in at `version` 0, so any Event replaces one. The Workers' Pay groups are Files' own, as Worker seeds none. No Operations team or Payroll provider has members, as Entities seeds none. On a deployed stage the seed writes nothing: the announces above fill the Copies.

## Maintenance

Files honours Maintenance [as every External App does](../../docs/external-apps.md#maintenance): its server shows the maintenance page, `FilesOutboxSweep` skips its runs, and `FilesSubscriber` is paused, its Events waiting on `FilesEvents`.

## Checks

Run [every External App's checks](../../docs/external-apps.md#checks) from `external/files/`. A data or receiver test fills Files through `receive` with the hand-made Events of `app/test/events.ts`.

### e2e

Files' suite runs as [every External App's](../../docs/external-apps.md#e2e) does, one run per machine: `npm run e2e` (`e2e/run.ts`) takes the lock the platform's `npm run e2e` takes, and stops at once, saying whose run holds it, while another run does. Arguments after `--` go to Playwright.

- **Its servers**: the stub at `https://localhost:5389`, and Files at `http://files.poc.localhost:5388`.
- **Its database** is `files_e2e`, seeded with `localSeed`, and **its FGA store** `files-e2e`.
- **Its Users**: `alice`, an Administrator, signs in by default, and `will`, a Worker, is refused.
- **Its spec**: `e2e/tests/sign-in.spec.ts`, where alice signs in, sees Files empty, with Files in the Isolated sidebar, and signs out, and will sees Not permitted.
