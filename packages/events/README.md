# @poc/events

Event shapes, the outbox that makes a committed write’s Event certain to go out, publishers and subscriber handlers ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md), [ADR 0014](../../docs/adr/0014-apps-share-data-by-events-into-copies.md), [ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md), [ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)).

- **`@poc/events`** (`src/index.ts`): Zod shapes, `detailSchemas`, type guards and `workerFields` / `accountFields` — safe to import anywhere.
- **`@poc/events/server`** (`src/server/index.ts`): outbox, publishers, `reseed` / `seedCopy`, `applyToCopy` / `applyCountryYear`, subscriber handlers and `announceSessionEnded`.

## Rules every Event follows

- **Identity and ordering**: each Event’s `id` is a ULID minted with the write (also its outbox row’s id); EventBridge’s envelope id isn’t used. Every real record change bumps `version`, and Copies apply an Event only when its `version` is higher. Never order by `updatedAt`: overlapping transactions can commit in reverse order.
- **`before`**: changed fields with their values before the write, matching History ([ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)), filled by `recordAndAnnounce`, `writeAndAnnounce` and `reseed`. Absent on `added` Events and on Events from publishers a deploy behind; Copies ignore it (it’s for the Inbox).
- **Schema evolution**: **a shape changes only by adding optional fields**, as migrations only expand ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). Zod strips unknown fields by default. Never rename, retype or remove a field anyone still reads, and never add a value to a closed enum — use a new `detail-type` instead. Fixed-value record columns (status, plan, country, roles, etc.) are plain strings in schemas so owning Apps can add values without breaking receivers a deploy behind. Sync `reason` and leave `unit` fall back to `"other"` for unknown values.
- **No sensitive free text on the Bus**: Notes (`Worker note added`, `Account note added`, Track’s `Note added`) never carry note text; Overseas basis events never carry reference or note (including in `before`); Files events never carry titles, messages, file names, File kinds or reasons.

## Event families

Exact `source`, `detail-type` and field schemas live in `src/index.ts`. Notable cross-App rules and exceptions:

### Country-year snapshots

Holidays announces each **Country-year** whole (`Holidays changed`, `Holidays announced`, [ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md), [ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)), carrying only Holidays that count (never Removed or Dropped). Version 0 is a seeded Copy’s, replaced by any real snapshot; `applyCountryYear` never deletes a Country-year. The Inbox’s rule filters to `Sync finished` alone so a Sync’s burst of snapshots never reaches it.

### Working week Events

Holidays owns Working weeks (`poc.holidays`, [ADR 0122](../../docs/adr/0122-holidays-keeps-each-countrys-working-week-and-entities-and-time-hold-copies.md)). Receivers of `poc.holidays` check `isWorkingWeekEvent` before treating an Event as a Country-year snapshot. A Working week has no `archived`: removing one is a `changed` with `removed: true` (resetting days to Monday–Friday), and re-adding is an `added` at the next `version`.

### Entities’ and Track’s Events

Entities announces Legal Entities, Pay groups, Operations teams, Payroll providers, Supplementary cycles, Off-cycles and Live Schedules ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md), [ADR 0061](../../docs/adr/0061-a-workers-pay-group-is-kept-by-worker-and-entities-changes-that-break-it-make-them-misassigned.md), [ADR 0109](../../docs/adr/0109-operations-team-members-are-kept-by-entities-and-only-they-open-its-files.md), [ADR 0110](../../docs/adr/0110-payroll-provider-members-are-kept-by-entities-lapse-unless-renewed-and-see-what-their-provider-runs.md), [ADR 0118](../../docs/adr/0118-files-go-to-a-payroll-provider-outside-the-uk-only-while-its-overseas-basis-is-in-force.md)), plus daily reminders (`Payroll provider memberships ending`, `Overseas basis review due`, [ADR 0074](../../docs/adr/0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)) and `Bulk generation ended`, for the Inbox to tell whoever started it. A Live Schedule never changes and has no `version`: receivers dedupe on `id`. An Operations team’s optional `kind` never changes, so it’s never in `before` ([ADR 0123](../../docs/adr/0123-hr-and-account-teams-reach-records-by-country-through-coverage-objects-in-fga.md)).

Track announces `poc.track` Pay run, Milestone and Note events for nudging and Home’s Copy (`payRun` was added additively, so receivers ignore Pay run events without it).

### Time Events

Time announces Types, Time off, Working patterns, Timesheet days and reminders under `poc.time` ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md), [ADR 0074](../../docs/adr/0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md), [ADR 0077](../../docs/adr/0077-a-stretch-is-wall-clock-time-on-the-day-it-starts-with-no-time-zone.md), [ADR 0079](../../docs/adr/0079-a-timesheet-reminder-is-sent-once-per-missing-day-kept-in-a-table-of-reminders-sent.md), [ADR 0084](../../docs/adr/0084-leave-for-an-arrival-counts-in-weeks-of-calendar-days-or-in-working-days.md), [ADR 0086](../../docs/adr/0086-a-policy-counts-each-type-in-days-or-hours-and-every-counted-day-stores-both.md), [ADR 0103](../../docs/adr/0103-an-occasion-fixes-its-setting-when-made-and-a-rolling-period-stores-nothing.md), [ADR 0119](../../docs/adr/0119-a-type-in-calendar-days-says-which-days-count-and-only-days-entered-ever-do.md)). While a request is Requested, `Time off added` and `Time off changed` may carry `approval`, where its approval is, whose `reason` is there only when the Event brought it to a step, and `workerName` ([ADR 0126](../../docs/adr/0126-fga-says-what-kind-of-approver-a-user-is-and-time-says-which-step-a-request-is-at.md)). `Time off awaiting approval` reminds whoever may pass a request’s step, and is one Event with an id of its own for each reminder; `Approval workflow changed` says who changed an Account’s, and whether it’s now its own or the default, never its steps ([ADR 0126](../../docs/adr/0126-fga-says-what-kind-of-approver-a-user-is-and-time-says-which-step-a-request-is-at.md)). Policies and Adjustments are never announced, and no Event carries an Arrival or Occasion (not even its id). Because older receivers before `"other"` fallback refuse `hours` or `calendarDays` units, the platform deploys before Time publishes them ([Time’s deploy order](../../external/time/README.md#the-deploy-order)).

### Files Events

Files announces what happened to a Transfer or File request under `poc.files`, never what was sent ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)). Only `Transfer became a Misdelivery` reveals a Misdelivery (for Administrators alone). `toldApart` on `Transfer recalled` lists receiving-side emails already told by their own `Copies to delete` event so the Inbox omits them from the recall notice. Reminders (`filesReminderDetailTypes`, [ADR 0116](../../docs/adr/0116-files-tells-each-person-by-email-unless-they-turn-it-off-never-a-title-and-a-possible-breach-always.md)) change no record and nudge no page.

### Account announced

`Account announced` (`poc.account`) carries the whole Account at its current `version` for `npm run announce` to refill Copies made after an Account last changed ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)). `subscriberHandler` hands it to `receive` (`applyToCopy` changes nothing already up to date); Access makes no User from it, the Inbox tells nobody, and `NudgeForwarder` nudges no page. Account’s README has the runbook.

### Worker announced

`Worker announced` (`poc.worker`) is Worker’s counterpart to `Account announced` (ADR 0045, [ADR 0064](../../docs/adr/0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)), handled the same way by Copies and ignored by Access, Inbox and `NudgeForwarder`. Worker’s README has the runbook.

### Email changes, Page views and Sessions

- **`Email changed`** (`poc.settings`, [ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)): trims and lowercases `from` and `to` on parse ([ADR 0021](../../docs/adr/0021-novu-knows-a-user-by-their-lowercased-email.md)); `id` is the Email change’s ULID for deduplication.
- **`Email change requested`** (`poc.worker` and `poc.account`) and **`Email change refused`** (`poc.settings`) ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)): `Email change requested` is the only Event whose `detailSchemas` entry accepts two `source`s; `subscriberHandler` passes only `Email changed` from `poc.settings` to `receive`.
- **`Page viewed`** and **`Session ended`** (`poc.shell`, [ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)): best-effort, no outbox. `Page viewed` redacts credential-like query parameters and holds no names or emails. **`Session ended` carries `poc.shell` even when Settings sends it** (after an Email change) so it never reaches `poc.settings` subscribers; Service keeps the earliest `at` per `sid`. `announceSessionEnded` never rejects.

## Field labels

`workerFields` and `accountFields` name each record kind’s changeable fields in form order so Changes tabs and Notifications match the form. Bookkeeping fields and Account’s legacy `owner` are excluded. **When a form gains a field, add it to its list in the same change.**

## How a write publishes its Event

An owning App’s data factory runs writes through `writeAndAnnounce` (single Change + Event) or `writeThenDrain` with `recordAndAnnounce` / `addToOutbox` (multiple Changes/Events, or nested calls): the write, its History Change ([`@poc/history`](../history/README.md), [ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)) and outbox row commit in one transaction, then `drainAfterWrite` runs before the response returns (since Lambda freezes after responding). When given an already-open transaction, `writeThenDrain` joins it and leaves draining to the caller; pass the exact `trx` object to `addToOutbox`, not a plugin-wrapped one, so `writeThenDrain` knows something was added.

- **Delivery is at-least-once.** `drainOutbox` locks rows `FOR UPDATE SKIP LOCKED` and deletes only rows the publisher accepted; receivers must tolerate duplicates.
- **A write never fails on its drain.** `drainAfterWrite` aborts and rolls back the batch after ~2 s so rows unlock before Lambda freezes, backed up by `idle_in_transaction_session_timeout`. Unsent rows wait for the next drain or `<App>OutboxSweep` (`infra/database.ts`, daily while `minCapacity` is `0 ACU`, every minute otherwise).
- **The outbox table** is created by each publishing App’s own migration (since migrations import no package code) and is the only table `<app>_app` may delete from.

## How an App receives Events

Each receiving App has one subscriber filtered on `source` (Settings on `detail-type` too): `declareSubscriber` (`infra/database.ts`) for Apps with a database, or `declareBusSubscriber` (`infra/subscriber.ts`) for Access and Inbox.

- **`receive`** applies Copies via `applyToCopy` (inserts unknown records so `changed` before `added` works, updates only on a higher `version`, never deletes). Test on `testDb()` with duplicate and out-of-order Events.
- **Nudges** ([ADR 0016](../../docs/adr/0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)): send a Nudge via `bestEffort(nudger)` only when `applyToCopy` changed a row, so pages refetch only after the Copy updates and duplicates nudge nobody ([`@poc/nudge`](../nudge/README.md)).
- **Buffered behind SQS** ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)): every subscriber with a failure queue reads `<App>Events` through `bufferedHandler`, which reports only throwing records as batch item failures. While `paused` (`writerPaused("<app>")`) is true, it re-enqueues fresh copies with SQS’s 15-minute delay and acknowledges the originals so Maintenance duration never counts towards `maxReceiveCount` (5). Sweeps stand down via `sweepHandler`’s `paused` or `unlessPaused`. Service’s subscriber has no failure queue and hears its rule directly.
- **`subscriberHandler` vs `eventHandler`** (`src/server/subscriber.ts`): `subscriberHandler` is buffered, opens a single-connection DB pool lazily, and passes only `ReceivedEvent`s (`isReceivedEvent`) to `receive`, acknowledging anything else. `eventHandler` passes every known `BusEvent` and opens no database.
- **Writing on an Event**: Apps whose `receive` writes their own records (e.g. on `Email changed`) link the Bus via `declareSubscriber`’s `publishes`.
- **Unknown vs invalid**: an unknown `detail-type` is logged and acknowledged (so a publisher a deploy ahead never fills the DLQ); a known `detail-type` with invalid `detail` or wrong `source` throws to be retried.
- **Ordering with migrations**: subscribers take `<APP>_DATABASE_MIGRATION` so they update after migrations; an Event arriving before Copy tables exist throws and retries.
- **Failed Events** land in `<App>FailedEvents` (`infra/subscriber.ts`) for inspection only; a Copy stays stale until the next write to that record. Service has no DLQ.
- **Under `sst dev`**, the EventBridge rule is real in AWS and forwards to the laptop; when `sst dev` is off, Events are dropped as successes so local Copies drift. An Isolated App receives nothing ([docs/development/events-and-nudges.md](../../docs/development/events-and-nudges.md#events)).

## Infra

One Classic `sst.aws.Bus` per stage (`infra/bus.ts`, real AWS even under `sst dev`, against a quota of 100 Classic buses per account per Region). Every stage publishes its name and ARN to SSM (`infra/platform.ts`) for External Apps’ `platformBus()` (`events:PutEvents` only).

## Things the code won’t tell you

- **PutEvents to a bus that doesn’t exist answers 200 and drops the Events**, uncounted in `FailedEntryCount`. Always read the bus name from the link, never a literal.
- **PutEvents answers 200 even when entries fail**, so `eventBridgePublisher` checks each entry and throws `PublishError` naming refused entries. Its retries and timeouts are sized to fit inside a write’s 2 s drain.
- **`eventBridgePublisher` reads the Bus’s name when it publishes**, so a server without the `Bus` link still serves and its Events wait in the outbox. `AWS_ENDPOINT_URL_EVENTBRIDGE` redirects it to a fake (used by tests and e2e’s stub).
- **Tests run against Postgres** on a stand-in App (`test/fixture.ts`), so they need Docker.
