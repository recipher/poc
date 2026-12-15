# @poc/events

Events: what Worker and Account announce over EventBridge when one of their records changes, so other Apps can keep Copies of them without reading their databases ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md), [ADR 0014](../../docs/adr/0014-apps-share-data-by-events-into-copies.md)), what Holidays, an External App, announces when a Sync finishes ([ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)) and of each Country-year it holds ([ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md)), what Entities, another, announces when a Legal Entity, a Pay group or a Working week changes ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)), what Time, another, announces when a Type or Time off changes (ADR 0044), what Settings announces when a User's Email change is confirmed ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)), and what the Shell announces for each Page view and ended Session ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). The shapes, the outbox that makes a committed write's Event certain to go out, the publishers and the subscriber handlers.

## Exports

- **`@poc/events`** (`src/index.ts`): shapes only, safe anywhere. Each Event's `source`, `detail-type`s and zod `detail` schema; `BusEvent`, every Event on the Bus; `detailSchemas`, what a receiver validates against; `isRecordEvent`, whether a `BusEvent` is about an Account, a Worker, a Legal Entity, a Pay group or a Working week, `isOwningAppRecordEvent`, whether it's about an Account or a Worker, and `isLegalEntityEvent` / `isPayGroupEvent` / `isWorkingWeekEvent`, which of Entities' it is, announced ones included, `isOwningAppAnnouncedEvent`, whether it's an Account or a Worker announced again; and `workerFields` / `accountFields` (see [Field labels](#field-labels)).
- **`@poc/events/server`** (`src/server/index.ts`): the outbox (`addToOutbox`, `drainOutbox`, `drainAfterWrite`, `sweepHandler`, `unlessPaused`), `writeAndAnnounce`, the `Publisher` port with `eventBridgePublisher` and `memoryPublisher`, `publishInBatches` for an announce script, `reseed` and `seedCopy` for seeds, `applyToCopy`, `applyCountryYear`, the subscriber handlers `eventHandler`, `bufferedHandler` and `subscriberHandler`, and `announceSessionEnded`. Each is documented where it's defined.

## What an Event carries

A record Event's `detail` is `{ id, by, account, before? }` or `{ id, by, worker, before? }`:

- `id` is a ULID minted with the write, the Event's own identity and its outbox row's id. EventBridge's envelope id isn't used.
- `account` or `worker` is the whole record after the write, `archived`, `version` and `updatedAt` included. An Account carries its Account `members` too, each `{ email, roles }` ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)); an Event from before Accounts had members lacks them, so receivers read a missing one as none. Likewise its `closures`, each `{ date, name }`, `name` null for one without, and its `workedHolidays`, each `{ date }`, both by date ([ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)); an Event from before Accounts had them lacks them, so receivers read a missing list as none.
- `before` is the fields the write changed, with their values before it, exactly as its Change's `before` holds them in the History ([ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)), less any field the record's Events never carry. `writeAndAnnounce` and `reseed` fill it, so a publishing App builds nothing for it. An `added` Event has none, nor has one from a publisher a deploy behind or an outbox row written before Events carried it, so receivers treat it as optional. Copies ignore it: it's for the Inbox.

Every real change bumps the record's `version`, and a Copy applies an Event only when its `version` is higher than the one it holds, so duplicate and out-of-order Events change nothing. `updatedAt` isn't for ordering: overlapping transactions can commit in the opposite order to their start times.

Columns with a fixed set of values (status, plan, country) are plain strings in the schemas: the owning App's check constraints decide them, and a value it adds later mustn't make a receiver one deploy behind refuse the Event.

**A shape changes only by adding fields**, as migrations only expand ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). Receivers treat new fields as optional, and parsing strips fields a schema doesn't know (zod's default). Never rename, retype or remove a field anyone still reads: a change that can't be made by adding is a new `detail-type`. There's no schema version. The same goes for a new value of a closed enum (a Sync's `outcome`, a Page view's `via`): a receiver a deploy behind would refuse it, so it's a new `detail-type`. A Sync's `reason` is the exception: one a receiver doesn't know parses as `other`.

## Sync finished

Holidays announces `Sync finished` (`poc.holidays`) once a Sync's outcome is committed, on the platform's Bus, which its Sync Lambda links through `platformBus()` from `@poc/auth/platform-links` ([ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)), through its outbox, in the outcome's transaction ([ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md)). Its `id` is the Sync's own ULID and `by` the User who started it.

It's part of the Shell–App contract (`@poc/frame`'s README): Holidays vendors `@poc/events` for it, so it changes only by adding fields. The Inbox's rule takes it, and no other Holidays Event, to tell the Administrator who started the Sync.

## Country-year snapshots

Holidays announces each **Country-year** whole, as one snapshot, for Entities and Account to keep Copies of ([ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md), [ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)): `Holidays changed` after a write to it, and `Holidays announced` when `npm run announce` publishes every Country-year again to fill a Copy ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)). Both carry the same `detail` (`countryYearSnapshotDetail`):

- `id`, the Event's own ULID and its outbox row's id; `country` and `year`; and `version`, the Country-year's, bumped by every write to it. Version 0 is a seeded Copy's, which any real snapshot replaces.
- `holidays`: every Holiday that counts, which may be none (an empty Country-year is still held). Each has its `name`, `date`, `observed` (its Observed date, left out when it's taken on its date) and `regions`, by `@poc/ui`'s codes, none meaning the whole Country. Removed and Dropped Holidays, and anything else Holidays keeps of them, aren't in it.

Not a record Event, nor a per-Holiday one: a receiver replaces what it holds of the Country-year with the snapshot when its `version` is higher than the one it holds, so duplicates and late ones change nothing. `applyCountryYear` does that to a Copy keyed by `country` and `year`, and never deletes, so no Country-year is pruned. Account and Entities still apply snapshots with their own upserts; Time uses it. They're part of the Shell–App contract as `Sync finished` is, so they change only by adding fields. Only Entities' and Account's rules take them, Account's naming the two alone; the Inbox's names `Sync finished` alone, so a Sync's burst of snapshots never reaches it.

## Legal Entity Events

Entities, an External App, announces `Legal Entity added`, `changed`, `archived` and `restored` (`poc.entities`) from its own outbox, in the transaction of the write and its Change ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)). Each `detail` is `{ id, by, legalEntity, before? }`, carrying the whole Legal Entity as a record Event carries its record: `accountId` is null for an Internal Legal Entity, and `registrationNumber` null when it has none.

- **A Timesheet day saved**: `Timesheet day changed` (`timesheetDayChangedDetailType`), from each save of a day of a Worker's Timesheet that changes it ([ADR 0077](../../docs/adr/0077-a-stretch-is-wall-clock-time-on-the-day-it-starts-with-no-time-zone.md)); a save that changes nothing announces nothing. Its `detail` (`timesheetDayChangedDetail`) is `{ id, by, timesheetDay, before?, reason? }`: `timesheetDay` is the day after the save, `workerId`, `date`, `version`, `stretches` (in order, each `{ start, end }` as `HH:MM` on the Worker's own clock with no zone, an end at or before its start being on the next day), `notWorked`, `updatedAt` and `updatedBy`; `before` the changed fields' values before it, as its Change holds them, absent on a first record; and `reason` a Correction's ([ADR 0080](../../docs/adr/0080-a-timesheet-correction-is-a-change-after-the-days-missing-line-with-a-reason-kept-in-history.md)), when it is one. Added additively: the Inbox and the Nudge forwarder ignore it until they're taught it.
- **Missing days reminded**: `Timesheet missing` (`timesheetMissingDetailType`), which Time's daily reminder job announces once per run for each Worker whose Timesheet is Required with days newly Missing, each day reminded once ([ADR 0079](../../docs/adr/0079-a-timesheet-reminder-is-sent-once-per-missing-day-kept-in-a-table-of-reminders-sent.md)), for the Inbox to tell the Worker. Its `detail` (`timesheetMissingDetail`) is `{ id, by, workerId, dates }`: `by` is System, and `dates` the days newly reminded, oldest first, at least one. Added additively: the Inbox's rule names it, and the Nudge forwarder, which hears all of `poc.time`, nudges nobody for it.

They're part of the Shell–App contract (`@poc/frame`'s README): Entities vendors `@poc/events` for them, so they change only by adding fields. They're record Events (`RecordEvent`) but not an owning App's (`Event`): `isRecordEvent` says yes, so `subscriberHandler` hands them to `receive`, where Account and Worker apply them to their Copies of Legal Entities, and `isOwningAppRecordEvent` says no, so Home ignores them and the Inbox tells nobody about them.

## Pay group Events

Entities announces `Pay group added`, `changed`, `archived` and `restored` (`poc.entities`) as it does a Legal Entity's. Each `detail` is `{ id, by, payGroup, before? }`, where `payGroup` carries only what a Copy keeps: `id`, `name`, `legalEntityId`, and the `audited` fields. A Pay group's other columns (its Pay frequency, Pay date rule and so on) stay in Entities. They're record Events, as a Legal Entity's are: Worker applies them to its Copy of Pay groups ([ADR 0061](../../docs/adr/0061-a-workers-pay-group-is-kept-by-worker-and-entities-changes-that-break-it-make-them-misassigned.md)), and Account, which hears Entities' `source` too, ignores them.

## Working week Events

Entities announces `Working week added` and `Working week changed` (`poc.entities`) as it does a Legal Entity's, through the same outbox, for Time's Copy of Working weeks ([ADR 0053](../../docs/adr/0053-working-weeks-are-set-by-hand-in-entities-undated-and-monday-to-friday-unless-set.md)). Each `detail` is `{ id, by, workingWeek, before? }`, where `workingWeek` is `id`, `country`, `days` (ISO weekdays, Monday 1 to Sunday 7), `removed`, `version`, `updatedAt` and `updatedBy`. A Working week has no `archived`: removing one is a `changed` with `removed` true and its days back to Monday to Friday, and adding it back is an `added` of the same record a version on. They're record Events, as a Pay group's are, so they tell nobody; Worker and Account, which hear Entities' `source` too, ignore them.

`Working week announced` carries the same `detail`, for Entities' `npm run announce`, as `Pay group announced` does.

## Legal Entity announced and Pay group announced

`Legal Entity announced` and `Pay group announced` (`poc.entities`) carry the whole record at its current `version`, in the same `detail` as its record Events, for Entities' `npm run announce` to fill a Copy made after the record last changed ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)), as `Account announced` does. They aren't record Events: `subscriberHandler` hands them to `receive` (they're `ReceivedEvent`s), where Worker applies both, and Account `Legal Entity announced`, with `applyToCopy`.

## Time Events

Time, an External App, announces from its own outbox, as Entities does ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)), under `poc.time` (`timeSource`). Its Policies and Adjustments are never announced.

- **Types**: `Type added`, `changed`, `archived` and `restored` (`timeTypeDetailTypes`), from every write to a Type. Each `detail` is `{ id, by, type, before? }`, carrying the whole Type: `name`, `family` (`leave` or `absence`, a plain string), `archived` and the `audited` fields. `Type announced` (`timeTypeAnnouncedDetailType`) carries the same `detail`, for Time's `npm run announce`, as `Pay group announced` does.
- **Time off**: `Time off added` and `Time off changed` (`timeOffDetailTypes`); Time off is never Archived, so deciding, cancelling and correcting it are each a `changed` whose `before` holds what it was, the state included ([ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)). Each `detail` is `{ id, by, timeOff, before?, reason?, typeName? }`: `timeOff` is the whole record, `workerId`, `typeId`, `state` (a plain string), `firstDay`, `lastDay` (null for Open Absence), `startsAfternoon`, `endsMorning`, `days` (the Working days it counts, in whole and half days, null while Open), `version`, `updatedAt` and `updatedBy`; `reason` is its Change's, typed by whoever made it or System's cause, when it has one; `typeName` is its Type's name at the write, which the Inbox words its Notifications with ([ADR 0072](../../docs/adr/0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)), added additively, so a publisher that leaves it out still parses. `Time off announced` (`timeOffAnnouncedDetailType`) carries the same `detail`.
- **A Carry-over about to expire**: `Carry-over expiring` (`carryOverExpiringDetailType`), which Time's daily job announces once per Carry-over whose carried days would Lapse, for the Inbox to tell its Worker ([ADR 0074](../../docs/adr/0074-a-reminder-is-an-event-the-owning-apps-job-announces-once-marking-the-record-it-reminded.md)). Its `detail` (`carryOverExpiringDetail`) is `{ id, by, carryOverId, workerId, typeId, typeName, unusedDays, lastDay }`: `by` is System; `unusedDays` the days that would Lapse, in whole and half days, more than none, as Time worked them out that day; and `lastDay` the last day they may be used. Added additively: the Inbox's rule names it, and the Nudge forwarder, which hears all of `poc.time`, nudges nobody for it.

They're part of the Shell–App contract (`@poc/frame`'s README): Time vendors `@poc/events` for them, so they change only by adding fields. None is a record Event (`isRecordEvent` says no), as nothing keeps a Copy of them: `subscriberHandler` acknowledges them without calling `receive`.

## Account announced

`Account announced` (`poc.account`) carries the whole Account at its current `version`, in the same `{ id, by, account }` `detail` as Account's record Events. `npm run announce` publishes one for every Account, so a Copy made after an Account last changed can be filled ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)). Only the Apps that keep a Copy of Accounts act on it, with `applyToCopy`, so it changes nothing a Copy already holds. It isn't a record `Event`: `subscriberHandler` hands it to `receive` (it's a `ReceivedEvent`), where Entities, Worker and Home apply it to their Copies and Account ignores it; Access makes no Owner a User from it, the Inbox tells nobody, and `NudgeForwarder` nudges no page, as no Account changed. External Apps hear it as part of the contract. Account's README has the runbook.

## Worker announced

`Worker announced` (`poc.worker`) is Worker's `Account announced`: the whole Worker at its current `version`, `payGroupId` included, in the same `{ id, by, worker }` `detail` as Worker's record Events. Worker's `npm run announce` publishes one for every Worker, so a Copy made after a Worker last changed, such as Entities' ([ADR 0064](../../docs/adr/0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)), can be filled (ADR 0045). It isn't a record `Event`: `subscriberHandler` hands it to `receive` (it's a `ReceivedEvent`), where Entities, Account and Home apply it to their Copies of Workers with `applyToCopy`; Access makes no Owner a User from it, the Inbox tells nobody, and `NudgeForwarder` nudges no page, as no Worker changed. External Apps hear it as part of the contract. Worker's README has the runbook.

## Email changed

Settings announces `Email changed` (`poc.settings`) from its outbox, in the transaction that confirms a User's Email change, so each App moves what it keys by the old email to the new one ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). Its `id` is the Email change's own ULID, the same on every delivery, so a receiver can tell a duplicate. `from` and `to` are trimmed and lowercased as they parse, as Novu's subscriber ids are ([ADR 0021](../../docs/adr/0021-novu-knows-a-user-by-their-lowercased-email.md)); `toEmailKey` does the same to an email to compare.

It's a `BusEvent` but not a record `Event`: no Copy is kept of it. `subscriberHandler` hands it to Worker's and Account's `receive`, which move their Owner emails as Changes by System with `emailChangeReason` as the reason. Home's ignores it. An External App's vendored `@poc/events` a deploy behind doesn't know the `detail-type`, and its handler logs and acknowledges it.

## Email change requested

Worker and Account each announce `Email change requested` (`poc.worker`, `poc.account`) from their outboxes, when whoever may change a record's Owner email says the new one is the Same person's, for Settings to start an Email change for them ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)). The `detail` is `{ id, record: { kind, id }, oldEmail, newEmail, by }`; `newEmail` is as typed, for Settings to refuse if malformed. It isn't a Change.

It's the one `detail-type` with two `source`s: its `detailSchemas` entry's `source` is an array, and a receiver takes it from either. Only Settings' rule names it (by `detail-type` too); `subscriberHandler` acknowledges it without calling `receive`, and the Inbox and Access ignore it.

## Email change refused

Settings announces `Email change refused` (`poc.settings`) from its outbox when it can't start an Email change Worker or Account asked for, so the Inbox tells whoever asked why ([ADR 0042](../../docs/adr/0042-an-owners-email-change-can-be-asked-for-from-their-record-and-settings-starts-it-from-an-event.md)). The `detail` is the request's `{ id, record: { kind, id }, oldEmail, newEmail, by }`, as asked, and a `reason` from `emailChangeRefusalReasons`: `malformed`, `inUse`, `noUser`, `ambiguous` or `neverSignedIn`. Its `id` is the request's, so a refusal of a duplicate is the same Event. A new reason would be refused by a receiver a deploy behind, so it's a new `detail-type`.

Only the Inbox acts on it. Worker's, Account's and Access's rules hear Settings' `source` too, so `subscriberHandler` hands their `receive` only `Email changed`, by `detail-type`, and acknowledges this; Access acts on `Email changed` alone.

## Note added

Worker announces `Worker note added` (`poc.worker`) and Account `Account note added` (`poc.account`) from their outboxes, in the transaction that adds a Note, so it goes out only once the Note is committed. The `detail` is `{ id, by, worker }` / `{ id, by, account }`: the Note's ULID, its Author, and the record's id alone. The Note's text is never on the Bus.

They're `NoteAddedEvent`s, not record `Event`s (`isRecordEvent` is false; `isNoteAddedEvent` tells them apart): nothing keeps a Copy of a Note. `subscriberHandler` acknowledges them without calling `receive`, the Inbox tells nobody, and Access ignores them. Their one use is `NudgeForwarder`, which turns each into a Nudge for the record's open pages ([`@poc/nudge`](../nudge/README.md#who-nudges)). An owning App's `Publisher` and `writeAndAnnounce` take an `OwningAppEvent`: a record `Event` or a `NoteAddedEvent`.

## Page viewed

The Shell's server announces `Page viewed` (`poc.shell`) for each revision of a Page view its browser side sends it, best-effort and without an outbox, for Service's Trails ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)).

- `id` is made in the browser and the same on every revision. A title-only change bumps `revision`, so a receiver keeps the highest whatever the order they arrive in.
- `sid`, `user` and `impersonator` come from the Shell server's own Session, never from the browser.
- `location` has credential-like query parameters (`token`, `code`, `state`, `access_token`, `id_token`) redacted. The Event holds no names, emails or Contract level.

It isn't a record `Event`, so `subscriberHandler` acknowledges it without handing it on; Service's subscriber takes it through `eventHandler`. No External App hears `poc.shell`.

## Session ended

`Session ended` (`poc.shell`) goes on the Bus through `announceSessionEnded`, best-effort and without an outbox, once a Session is recorded as ended: by the Shell's server at sign-out (as `@poc/auth`'s `onSessionEnded`), and by Settings when an Email change ends the Session (not on its sign-out in Isolation). Service keeps when, against the `sid`, to show the Session as signed out rather than expired. A Session can end twice over (an Email change, then a sign-out), so a receiver keys on `sid` and keeps the earliest `at`.

**It carries the Shell's `source` even when Settings sends it.** `detailSchemas` gives each `detail-type` one `source`, and under `poc.settings` it would reach Worker's, Account's and the Inbox's subscribers, where `subscriberHandler` hands any `poc.settings` Event on as an `Email changed`.

`announceSessionEnded` never rejects: a failure is only logged, the Session ends all the same, and a lost one shows the Session as expired.

## Field labels

`workerFields` and `accountFields` name each record kind's changeable fields as its form labels them, in the form's order, so everything that names a changed field (the Changes tabs, the Notifications that say what changed) reads the same as the form. They hold labels only: formatting a value stays in each App.

The bookkeeping fields (`id`, `archived`, `version`, `updatedAt`, `updatedBy`) are never among them, nor is Account's legacy `owner`. **A field a form gains is added to its list in the form's place, in the same change as the form.**

## How a write publishes its Event

An owning App's data factory runs each write through `writeAndAnnounce`: the write, its Change (`addChange`, [`@poc/history`](../history/README.md)) and its Event (`addToOutbox`) go in one transaction, so a rollback records and announces nothing ([ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)). After the commit it awaits `drainAfterWrite` in the same request, since Lambda freezes once the response is sent. Building the Event, and what counts as a change, stay in the App. A no-op write writes, announces and drains nothing.

- **Delivery is at-least-once.** `drainOutbox` deletes only the rows the publisher accepted; an Event published but not deleted goes out again, so receivers must handle duplicates. Rows are taken `FOR UPDATE SKIP LOCKED`, so concurrent drains never wait on each other.
- **A write never fails on its drain.** `drainAfterWrite` logs a failed drain, or one still going after about 2 s, and its Events wait for the next drain. A drain that runs out of time is aborted, cancelling the in-flight PutEvents and rolling back the batch, so its rows are unlocked before Lambda freezes. As a backstop, each batch sets `idle_in_transaction_session_timeout`, so Postgres frees the rows of a drain frozen mid-publish.
- **The sweep.** Each publishing App has an `<App>OutboxSweep` (`declareOutboxSweep` in `infra/database.ts`; its handler is `packages/<app>/db/sweep.ts`). It runs daily while the clusters' `minCapacity` is `0 ACU`, since sweeping every minute would keep a pausable cluster awake, and every minute otherwise, so raising `minCapacity` at go-live is the only edit.
- **The outbox table** is created by each publishing App's own migration (Account's `2026121000_create_account_outbox`): copy it, since migrations import no package code. It's the only table `<app>_app` may delete from.

## How an App receives Events

Each receiving App has one subscriber filtered on `source` (Settings' on `detail-type` too): `<App>Subscriber` from `declareSubscriber` (`infra/database.ts`) for an App with a database, or `declareBusSubscriber` (`infra/subscriber.ts`) for Access and the Inbox. The `sources` each takes are in its `infra/<app>.ts`.

- **`receive`** is the App's own code (Worker's is `app/data/receive.server.ts`). It writes each Copy with `applyToCopy`, which inserts a record it doesn't know (so `changed` before `added` works), overwrites only on a higher `version`, never deletes, and resolves to whether it changed the Copy. Test it on `testDb()` with duplicate and out-of-order Events.
- **Nudges** ([ADR 0016](../../docs/adr/0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)): when `applyToCopy` changed a row, `receive` sends one Nudge through `bestEffort(nudger)`, so a page refetches only once its Copy has the change, and a duplicate or stale Event nudges nobody. A failed Nudge is swallowed: a retried Event would find the Copy up to date and nudge nobody anyway. See [`@poc/nudge`](../nudge/README.md).
- **Buffered behind a queue** ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)). Every subscriber with a failure queue reads `<App>Events`, an SQS queue its rule targets, so `npm run maintenance` can pause it. Its handler takes a batch of SQS records, each carrying the EventBridge Event: **`bufferedHandler`** hands each to an EventBridge handler in turn and reports those that throw as batch item failures, so only they are retried. It takes `paused` (`@poc/auth/maintenance`'s `writerPaused("<app>")`): while the App, or the suite, is under Maintenance, it hands the whole batch back to the queue, handling none of it, in case a batch gets past the paused mapping. It puts a fresh copy of each record back on its own queue (`queueUrl`, by default `POC_EVENTS_QUEUE_URL`), 15 minutes off, through an SQS client it takes injected, or makes, and acknowledges the original; a record it couldn't put back it reports as failed, to come back as usual. A copy starts its receive count again, so however long Maintenance lasts, nothing handed back counts towards the queue's `maxReceiveCount` of 5. A copy put back whose original then isn't deleted is handled twice, which the handler tolerates as any duplicate. A sweep stands down the same way: `sweepHandler`'s `paused`, or `unlessPaused(paused, sweep)` for one that drains more than the Events outbox, as Worker's and Account's do. Service's subscriber, which has no failure queue, hears its rule directly.
- **`subscriberHandler`** is buffered, and hands `receive` record `Event`s, each record announced again (`Account announced`, `Worker announced` and Entities' two) and `Email changed` (`ReceivedEvent`), and logs and acknowledges anything else, such as a `Sync finished`. **`eventHandler`** takes one EventBridge Event, hands on every known `BusEvent` and opens no database: the App's `receive` opens its own, as Service's does. The Inbox, Access and Settings wrap theirs in `bufferedHandler`.
- **Writing on an Event.** Worker's and Account's `receive` write their own records on `Email changed`, through `writeAndAnnounce`, so their subscribers link the Bus too (`declareSubscriber`'s `publishes`).
- **Unknown vs invalid.** An unknown `detail-type` is logged and acknowledged, so a publisher a deploy ahead doesn't fill the failure queue. A known one whose `detail` doesn't validate, or from the wrong `source`, throws, so it's retried and never silently dropped.
- **Ordering with migrations.** A subscriber takes `<APP>_DATABASE_MIGRATION`, so it updates only after the App's migrations. An Event that arrives before the Copy tables exist throws and is retried.
- **Failed Events** go to `<App>FailedEvents` (`infra/subscriber.ts`), for inspection only: an Event that fails for good leaves that Copy stale until the next write to the same record. Service has none, since losing a Page view is acceptable.
- **Under `sst dev`** the rule is real in the personal stage and forwards each Event to the laptop. With `sst dev` off, Events are dropped as successes, so local Copies drift. An Isolated App receives nothing ([docs/development.md](../../docs/development.md)).

## Infra

One Classic `sst.aws.Bus` per stage (`infra/bus.ts`), real AWS even under `sst dev`, against a quota of 100 Classic buses per account per Region. Every stage publishes its name and ARN to SSM (`infra/platform.ts`), for an External App's `platformBus()` to link it with only `events:PutEvents`.

## Things the code won't tell you

- **PutEvents to a bus that doesn't exist answers 200 and drops the Events**, uncounted in `FailedEntryCount`. A wrong bus name fails silently, so read it from the link, never a literal.
- **PutEvents answers 200 even when entries fail**, so `eventBridgePublisher` checks each entry and throws a `PublishError` naming the refused ones. Its retries and timeouts are sized to fit inside a write's 2 s drain.
- **`eventBridgePublisher` reads the Bus's name when it publishes**, so a server without the `Bus` link still serves and its Events wait in the outbox. `AWS_ENDPOINT_URL_EVENTBRIDGE` points it at a fake, as its test and e2e's stub do.
- **Tests run against Postgres**, on a stand-in App whose only table is an outbox (`test/fixture.ts`), so they need Docker, as `npm test` does.
