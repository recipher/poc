# @poc/events

Events: what Worker and Account announce over EventBridge when one of their records changes, so other Apps can keep Copies of them without reading their databases ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md), [ADR 0014](../../docs/adr/0014-apps-share-data-by-events-into-copies.md)), what Holidays, an External App, announces when a Sync finishes ([ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)), and what Settings announces when a User's Email change is confirmed ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)), and what the Shell announces for each Page view ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). The shapes, the outbox that makes a committed write's Event certain to go out, and the publishers.

## Exports

- **`@poc/events`**, shapes only, safe anywhere:
  - `accountSource` (`poc.account`) and `workerSource` (`poc.worker`), each Event's `source`.
  - `accountDetailTypes` and `workerDetailTypes`: the `detail-type`s by what happened (`added`, `changed`, `archived`, `restored`), such as `Account changed`. `EventKind`, the kind of Event, is that union.
  - zod 4 schemas for each `detail`, `accountDetail` and `workerDetail`, with their parts (`author`, `accountRecord`, `workerRecord`, `before`) and inferred types.
  - `AccountEvent`, `WorkerEvent` and their union `Event`: `{ source, detailType, detail }`.
  - `holidaysSource` (`poc.holidays`), `holidaysDetailTypes` (`{ syncFinished: "Sync finished" }`), `syncFinishedDetail`, its schema, with `syncOutcomes` and `syncFailureReasons`, and `HolidaysEvent`. See [Sync finished](#sync-finished).
  - `settingsSource` (`poc.settings`), `settingsDetailTypes` (`{ emailChanged: "Email changed" }`), `emailChangedDetail`, its schema, `EmailChangedEvent`, `toEmailKey(email)`, an email trimmed and lowercased as its `from` and `to` are, and `emailChangeReason` (`Email change`), the reason a Change it causes gives in its History. See [Email changed](#email-changed).
  - `shellSource` (`poc.shell`), the `source` of the Shell's Events, which only Service's rule names ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)), `shellDetailTypes` (`{ pageViewed: "Page viewed", sessionEnded: "Session ended" }`), `pageViewedDetail`, its schema, with `pageViewVias` and `PageViewVia`, and `PageViewedEvent`; `sessionEndedDetail`, its schema, and `SessionEndedEvent`. See [Page viewed](#page-viewed) and [Session ended](#session-ended).
  - `BusEvent` is every Event on the Bus: `Event`, `HolidaysEvent`, `EmailChangedEvent`, `PageViewedEvent` or `SessionEndedEvent`.
  - `eventKind(event)`: the `EventKind` of an `Event`, from its `detailType` (`Account archived` → `archived`).
  - `detailSchemas`: each `detail-type`'s `source` and `detail` schema, for a receiver to validate what arrives, `Sync finished`, `Email changed`, `Page viewed` and `Session ended` among them.
  - `isRecordEvent(event)`: whether a `BusEvent` is an `Event`, about an Account or a Worker, rather than Holidays' or Settings'.
  - `workerFields` and `accountFields`: each record kind's changeable fields, keyed by field and labelled as its form labels them, in form order (such as `{ name: "Name", role: "Role", accountId: "Account", … }`). See [Field labels](#field-labels).
- **`@poc/events/server`**, for the publishing App's server and its sweep, and the receiving App's subscriber:
  - `addToOutbox(trx, event)`, `drainOutbox(db, publisher, { signal })` and `drainAfterWrite(db, publisher)`. The outbox takes any `BusEvent`, not only record Events: Settings' holds `Email changed`, drained to a `Publisher<EmailChangedEvent>` (`drainOutbox`, `drainAfterWrite` and `sweepHandler` take the publisher's `E`).
  - `writeAndAnnounce(db, publisher, write)`, an owning App's write that records and announces its change, with `Announced`, what `write` gives back: `{ result, announce?, change? }`.
  - `Publisher`, the port: `publish(events, { signal })`, with `PublishError` naming the Events refused. `Publisher<E>` takes `E`, `Event` by default.
  - `eventBridgePublisher(busName)`, the adapter for the linked Bus, which takes any `BusEvent`, and `memoryPublisher<E>()`, the fake for tests (`memoryPublisher<HolidaysEvent>()` for Holidays').
  - `sweepHandler({ connection, publisher })`, an `<App>OutboxSweep`'s Lambda handler.
  - `reseed(trx, { table, rows, seededAt })`, an owning App's seed (`accounts` or `workers`) as a write by System: it inserts missing rows silently, puts back a row that differs from the seed or is Archived with `version` bumped and a `changed` or `restored` Event in the outbox, and leaves the rest alone. It records each Change by System in the owning App's History too: `added` for a row it inserts, `edited` (or `restored`, as the Event) for one it puts back, nothing for the rest. Its migrator publishes those Events once the seed commits (see `@poc/db`'s README).
  - `OutboxTable`, the outbox's row type.
  - `applyToCopy(db, table, row)`, how a receiver applies a record to a Copy: inserts it if the Copy doesn't know it, overwrites it only when `row.version` is higher, and never deletes. It resolves to whether it changed the Copy: `true` for an insert or a higher `version`, `false` for an equal or lower one (a duplicate or out-of-order Event).
  - `seedCopy(db, table, rows)`, a Copy's seed, built from the owning App's seed list (`@poc/account/seed`, `@poc/worker/seed`): each row goes in un-Archived at `version 1` and, as with `applyToCopy`, overwrites a row only when that `version` is higher, so it adds the records the Copy lacks and never rolls back one Events have moved on. `rows` hold the Copy's columns bar `archived` and `version`. Account's, Worker's and Home's seeds use it.
  - `eventHandler({ receive })`, a subscriber's Lambda handler for an App with no database, with `EventBridgeEnvelope` and `EventHandlerOptions`.
  - `subscriberHandler({ receive, connection })`, an `<App>Subscriber`'s Lambda handler for an App with a database, with `SubscriberOptions` and `ReceivedEvent`, what it hands `receive`: an `Event` or an `EmailChangedEvent`.
  - `announceSessionEnded(publisher, { now })`, what the Shell and Settings hand `@poc/auth` as `onSessionEnded`: given a `sid`, it puts one `Session ended` on the Bus, best-effort. See [Session ended](#session-ended).

## What an Event carries

`detail` is `{ id, by, account, before? }` or `{ id, by, worker, before? }`:

- `id` is a ULID minted with the write, the Event's own identity, and its outbox row's id. EventBridge's envelope id isn't used.
- `by` is the Author, `{ id, name, email }`.
- `account` or `worker` is the whole record after the write: every column but `created_at` and `created_by`, including `archived`, `version` and `updatedAt` (an ISO string). Worker's includes `accountId`.
- `before` is the fields the write changed, with their values before it, keyed as the record's fields, exactly as its Change's `before` holds them in the History ([ADR 0019](../../docs/adr/0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)): `{ archived: false }` for an `archived` Event, say, or `{ seats: 3, ownerEmail: null }` for a `changed` one. `writeAndAnnounce` fills it from the write's Change, and `reseed` from its own, so a publishing App builds nothing for it. An `added` Event has none. Nor has an Event from a publisher a deploy behind, or an outbox row written before Events carried it, so receivers treat it as optional. Copies ignore it: it's for the Inbox, to say what changed and who owned the record before.

Every real change bumps the record's `version`, and a Copy applies an Event only when its `version` is higher than the one it holds, so duplicate and out-of-order Events change nothing. `updatedAt` isn't for ordering: overlapping transactions can commit in the opposite order to their start times.

Columns with a fixed set of values (status, plan, country) are plain strings in the schemas: the owning App's check constraints decide them, and a value it adds later mustn't make a receiver one deploy behind refuse the Event.

**A shape changes only by adding fields**, as migrations only expand ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)). Receivers treat new fields as optional, and parsing strips fields a schema doesn't know (zod's default). Never rename, retype or remove a field anyone still reads: a change that can't be made by adding is a new `detail-type`. There's no schema version.

## Sync finished

Holidays announces `Sync finished` (source `poc.holidays`) once a Sync's outcome is committed, on the platform's Bus, which its Sync Lambda links through `platformBus()` from `@poc/auth/platform-links` ([ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)). Its `detail`, `syncFinishedDetail`, is:

```
{ id, by, year, outcome, counts: { added, updated, dropped, kept }, countries: { done, failed, total }, reason? }
```

- `id` is the Sync's own ULID, and `by` the User who started it, an `author`.
- `outcome` is `finished`, `finished-with-failures` (some Country failed) or `failed` (stopped). A new outcome is a new `detail-type`, since a receiver a deploy behind would refuse it.
- `counts` are the Holidays added, updated, dropped and kept (left alone as changed by hand); `countries` those done, failed and in all.
- `reason`, for a failed one, is why it stopped: `licence` (HolidayAPI refused our licence, or the quota ran out), `key-refused` or `other`. A reason a receiver doesn't know yet parses as `other`, so one can be added.

It's part of the Shell–App contract (`@poc/frame`'s README): Holidays vendors `@poc/events` for it, so it changes only by adding fields. It's in `detailSchemas`, so `eventHandler` hands it on; only the Inbox's rule names `poc.holidays`, to tell the Administrator who started the Sync (the Inbox's README). Holidays has no outbox in v1, so it publishes with `eventBridgePublisher` directly, once, and only logs a failure.

## Email changed

Settings announces `Email changed` (source `poc.settings`) once a User confirms an Email change, from its outbox in the confirmation's transaction, so each App moves what it keys by the old email to the new one ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)). Its `detail`, `emailChangedDetail`, is:

```
{ id, userId, from, to, at }
```

- `id` is the Email change's own ULID, the same on every delivery, so a receiver can tell a duplicate.
- `userId` is the User's Auth0 `user_id`.
- `from` and `to` are the old and new emails, trimmed and lowercased as they parse, as Novu's subscriber ids are ([ADR 0021](../../docs/adr/0021-novu-knows-a-user-by-their-lowercased-email.md)). Each must be an email.
- `at` is when it was confirmed, an ISO time.

It's a `BusEvent` but not a record `Event`: no Copy is kept of it, and `isRecordEvent` is false for it. `subscriberHandler` hands it to `receive`, beside record Events, for Worker and Account, whose rules name `poc.settings`, to move their Owner emails as Changes by System, each giving `emailChangeReason` as its reason (their READMEs); Home ignores it. It was added to the shapes additively, so an External App's vendored `@poc/events` is unaffected: one a deploy behind doesn't know the `detail-type`, and its handler logs and acknowledges it.

## Page viewed

The Shell's server announces `Page viewed` (source `poc.shell`) for each revision of a Page view its browser side sends it, best-effort and without an outbox, for Service to keep in its Trails ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). Its `detail`, `pageViewedDetail`, is:

```
{ id, revision, sid, user, impersonator, app, location, title, via, tab, time, received }
```

- `id` is the Page view's own id, a UUID made in the browser, the same on every revision. `revision` starts at 1 and a title-only change bumps it, so a receiver keeps the highest whatever the order they arrive in.
- `sid` is the Session's id, `user` the User's `sub` (the Impersonated User's, while impersonating), and `impersonator` the Impersonator's `sub`, or null. The Shell's server takes all three from its own Session, never from the browser.
- `app` is the App's slug, `location` its path, search and hash, with credential-like query parameters (`token`, `code`, `state`, `access_token`, `id_token`) redacted, and `title` the page's title.
- `via` is how the User got there, one of `pageViewVias`: `open`, `bridge`, `navigation`, `link`, `history` or `app`. A new one is a new `detail-type`, since a receiver a deploy behind would refuse it.
- `tab` is the browser tab's random id, `time` the browser's clock and `received` the Shell server's, each an ISO time.

It holds no names or emails, and no Contract level. It isn't a record `Event`, so `subscriberHandler` acknowledges it without handing it on; Service's subscriber takes it through `eventHandler`. It was added to the shapes additively: an External App's vendored `@poc/events` doesn't know it, and no External App hears `poc.shell`.

## Session ended

`Session ended` (source `poc.shell`) is put on the Bus, best-effort and without an outbox, once a Session is recorded as ended: by the Shell's server at sign-out, and by Settings when an Email change ends the Session ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). Service keeps when, against the `sid`, to show the Session as signed out rather than expired. Its `detail`, `sessionEndedDetail`, is:

```
{ id, sid, at }
```

- `id` is the Event's own UUID, made where it's sent. A Session can end twice over (an Email change, then a sign-out), so a receiver keys on `sid` and keeps the earliest `at`.
- `sid` is the Session's id, and `at` when it ended, by the sending server's clock, as an ISO time.

It carries the Shell's `source` even when Settings sends it. `detailSchemas` gives each `detail-type` one `source`, the Session is the one the Shell's Trails are keyed by, and only Service's rule names `poc.shell`. Under `poc.settings` it would reach Worker's, Account's and the Inbox's subscribers, and `subscriberHandler` hands any `poc.settings` Event on as an `Email changed`.

Both send it through `announceSessionEnded(publisher)`: the Shell hands it to `@poc/auth` as `onSessionEnded`, called once the sign-out record is written, and Settings calls it once its `endSession` after an Email change has written the record (not on its sign-out in Isolation). It never rejects: a Bus that fails or refuses is only logged, and the Session ends all the same. A lost one shows the Session as expired. It was added to the shapes additively, as `Page viewed` was.

## Field labels

`workerFields` and `accountFields` name each record kind's changeable fields, as its form labels them and in the form's order, so everything that names a changed field reads the same as the form: the Worker and Account Changes tabs, and the Notifications that say what changed. They hold labels only: formatting a value stays in each App (the Changes tabs spread them with `@poc/ui`'s `labelled`, then give some fields a `format`).

The bookkeeping fields (`id`, `archived`, `version`, `updatedAt`, `updatedBy`) are never among them, and nor is Account's legacy `owner`: they say nothing about what someone changed. A Changes tab that shows `archived` labels it itself. A field a form gains is added to its list in the form's place, in the same change as the form.

## How a write publishes its Event

A write that changes something, in the owning App's data factory (`createAccountData(db, user, publisher)`, `createWorkerData(db, user, publisher)`), runs through `writeAndAnnounce(db, publisher, write)`:

1. `write`, in one transaction, writes the record with `RETURNING`, bumping `version`, and returns `{ result, announce, change }`, `announce` the Event built from the returned row and `change` its Change, as `addChange` takes it. `writeAndAnnounce` adds the Change to the History with `addChange`, then the Event, carrying the Change's `before`, to the outbox with `addToOutbox`, in the same transaction. A rollback leaves no row, so a write that fails never records or announces.
2. After the commit, it awaits `drainAfterWrite(db, publisher)` in the same request, since Lambda freezes once the response is sent, and resolves to `result`.

Building the Event, and what counts as a change, stay in the App.

A no-op write (an edit that changes nothing, Archiving something already Archived) writes nothing, announces nothing, and doesn't drain.

`drainOutbox` publishes everything pending, older rows from earlier failed drains included. It takes rows `FOR UPDATE SKIP LOCKED`, oldest id first, in batches of 10 (PutEvents' limit), so concurrent drains take different rows and never wait on each other. It deletes only the rows the publisher accepted, then throws the publisher's error if there was one. Delivery is at-least-once: an Event published but not deleted goes out again, and receivers must handle duplicates.

`drainAfterWrite` never throws: a failed drain, or one still going after about 2 s, is logged, and the write succeeds. Its Events wait for the next write's drain or the sweep. A drain that runs out of time is aborted through its `signal`: the in-flight PutEvents is cancelled and the batch rolls back, so its rows are unlocked before the response goes and Lambda freezes. As a backstop, each batch's transaction sets `idle_in_transaction_session_timeout` to 10 s, so Postgres frees the rows of a drain frozen mid-publish.

### The sweep

Each publishing App has an `<App>OutboxSweep`, a `CronV2` declared with `declareOutboxSweep` in `infra/database.ts`, in the stage's VPC and linked to the App's database and the Bus, with a 30 s timeout. Its handler, `packages/<app>/db/sweep.ts`, is `sweepHandler` wired to `Resource.<App>Database` and the App's one publisher, from `app/lib/publisher.server.ts`. It drains the outbox as `<app>_app`, and throws when the drain does, so a failed run shows.

Its schedule follows the clusters' `minCapacity`, beside which the rule is written: `rate(1 day)` at `"0 ACU"`, since sweeping every minute would keep a pausable cluster awake, otherwise `rate(1 minute)`. So raising production's `minCapacity` at go-live is the only edit.

### The outbox table

Each publishing App's migration creates `outbox` (`id` text primary key, `source`, `detail_type`, `detail jsonb`, `created_at`), as Account's `2026121000_create_account_outbox` does. Copy it; migrations import no package code. `@poc/db`'s role step grants `<app>_app` `DELETE` on `outbox`, the only table an App deletes from.

## History

Each publishing App keeps every **Change** to its records in its own History ([ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)). History lives in [`@poc/history`](../history/README.md), which this package uses: its table, `addChange` and `readHistory` ([ADR 0027](../../docs/adr/0027-history-is-a-package-of-its-own-with-an-open-record-kind.md)).

Every write that changes a record hands `writeAndAnnounce` its Change, `{ record, kind, by, before, after }` (`@poc/history`'s `NewChange`), beside the Event it announces, and `writeAndAnnounce` calls `addChange` with it in the write's transaction, so a rollback loses both, then puts the Change's `before` on the Event. `reseed` calls `addChange` itself, by System. Worker's `record` is `worker` and Account's `account`.

## How an App receives Events

Each receiving App has one subscriber, `<App>Subscriber`, declared with `declareSubscriber` in `infra/database.ts` and filtered on `source` only (Worker's on `poc.account` and `poc.settings`, Account's on `poc.worker` and `poc.settings`, Home's on `poc.worker` and `poc.account`). Access and the Inbox have no database, so their `AccessSubscriber` and `InboxSubscriber` are declared with `declareBusSubscriber` in `infra/subscriber.ts`, on both (the Inbox's on `poc.holidays` too), and receive through `eventHandler`.

- **`receive(db, event, nudger)`** is the App's own plain code, beside its data (Worker's is `app/data/receive.server.ts`). It applies the Event to the App's Copies, tables named `<record>_copies` keyed by the record's `id` in the owning App, holding only the columns the App reads plus `archived` and `version`. It writes each with `applyToCopy`, which upserts only when the incoming `version` is higher than the Copy's, inserts a record it doesn't know (so `changed` before `added` works), and never deletes. It returns whether the Copy changed, so `receive` can act only on a real change. All four kinds of Event apply the same way. It ignores Events it doesn't need. Test it on `testDb()` with duplicate and out-of-order Events.
- **Nudging the App's pages** ([ADR 0016](../../docs/adr/0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)), in every receiver with a database (Worker, Account and Home): when `applyToCopy` changed a row, `receive` sends one Nudge, `{ kind, id }` for the record's kind and id, on the App's own topic through `bestEffort(nudger)` (`@poc/nudge/server`). So a page refetches only once its Copy has the change, and a duplicate or stale Event nudges nobody. A failed Nudge is logged and swallowed, never thrown: a retried Event would find the Copy up to date and nudge nobody anyway. Tests pass `memoryNudger()` and check `nudged`.
- **The subscriber module**, `packages/<app>/db/subscriber.ts`, a sibling of the migrator, is `subscriberHandler({ connection: () => Resource.<App>Database, receive: (db, event) => receive(db, event, nudger) })`, with one `realtimeNudger()` per container. Without the `Realtime` and `Nudges` links, as in `subscriber.test.ts`, it publishes nothing.
- **`eventHandler`** reads the EventBridge envelope (`source`, `detail-type`, `detail`), validates `detail` against `detailSchemas[detail-type]`, checks the `source` matches, and calls `receive(event)` with the typed Event, stripped of fields the schema doesn't know. The Event is a `BusEvent`, Holidays' too: a receiver ignores what it doesn't need (`isRecordEvent` tells them apart). It opens no database, so an App with none (Access) receives through it directly.
- **`subscriberHandler`** is `eventHandler` with a database: it calls `receive(db, event)`, keeping one `Kysely` per container (`max: 1`, 25 s to connect, for a paused cluster), made when the first known Event arrives. It hands `receive` record `Event`s, which Copies are kept of, and Settings' `Email changed` (together, `ReceivedEvent`), and nothing else: any other Event that reaches it, such as a `Sync finished`, is logged and acknowledged.
- **Writing on an Event.** Worker's and Account's `receive` take a `Publisher` too: on `Email changed` they write to their own records, through `writeAndAnnounce`, and drain their Events as their servers do. So their subscribers are linked to the Bus (`declareSubscriber`'s `publishes`) as well, and import the App's publisher.
  - An unknown `detail-type` is logged (`console.warn`) and acknowledged, so a publisher a deploy ahead doesn't fill the failure queue.
  - A known one whose `detail` doesn't validate, or from the wrong `source`, throws, so it's retried and never silently dropped.
- **Infra.** The Lambda runs in the VPC with the RDS certificates, a 30 s timeout and no reserved concurrency, linked to `<App>Database` (so it writes as `<app>_app`) and to `Realtime` and `Nudges` (`nudgeLinks.publisher` from `infra/realtime.ts`, to nudge, out through the NAT instance; never the token secret), and takes `<APP>_DATABASE_MIGRATION`, so it updates only after the App's migrations. An Event that arrives before the Copy tables exist throws and is retried.
- **Failed Events** go to `<App>FailedEvents`, a standard SQS queue keeping them 14 days. It's both the EventBridge target's DLQ (24 h and 185 attempts by default) and the Lambda's on-failure destination (2 retries over up to 6 h). It's for inspection only: an Event that fails for good leaves that Copy stale until the next write to the same record.
- **Under `sst dev`** the rule is real in the personal stage and its stub forwards each Event to the laptop, where the handler runs against Docker Postgres. With `sst dev` off, Events are dropped as successes, so local Copies drift. An Isolated App receives nothing.

## Publishers

- **`eventBridgePublisher(() => Resource.Bus.name)`**, built once per App, in `app/lib/publisher.server.ts`: the root middleware passes it to the data factory, and the sweep and migrator import it. It puts each Event as one entry, `Detail` the JSON `detail`. PutEvents answers 200 even when entries fail, so it checks each entry's result and throws a `PublishError` naming the refused ones. It reads the Bus's name when it publishes, so a server without the `Bus` link still serves and its Events wait in the outbox. It makes at most 2 attempts, each with 300 ms to connect and 600 ms to answer, so both fit in a write's 2 s drain, and cancels the request when the `signal` aborts. Region, credentials and endpoint come from the environment, and `AWS_ENDPOINT_URL_EVENTBRIDGE` points it elsewhere, as its test does at a fake `PutEvents` endpoint.
- **`memoryPublisher()`** keeps what it's given in `published` (and each call's Events in `batches`). `refuses: (event) => boolean` refuses some, as EventBridge refuses single entries; `throws: error` fails every call. `npm test` needs no AWS.

## Infra

One `sst.aws.Bus` per stage (`infra/bus.ts`), a Classic bus. It's real AWS even under `sst dev`, where it's the personal stage's own, and Account's and Worker's local servers publish to it with `sst dev`'s credentials. Account's and Worker's servers and sweeps link it. Each stage creates one, against a quota of 100 Classic buses per account per Region. Every stage publishes its name and ARN to SSM under `/poc/<stage>/platform/bus/…` (`infra/platform.ts`), for an External App's `platformBus()` to link it, granting only `events:PutEvents`.

## Things the code won't tell you

- **PutEvents to a bus that doesn't exist answers 200 and drops the Events**, uncounted in `FailedEntryCount`. A wrong bus name fails silently, so read it from the link, never a literal.
- **Tests run against Postgres.** This package's own tests use a stand-in App whose only table is an outbox (`test/fixture.ts`), migrated by `@poc/db`'s harness, so they need Docker, as `npm test` does.
