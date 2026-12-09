# How an External App hears a Platform App's Events, and a Platform App hears an External App's

Research for the Entities v1 map: Entities (an External App, `external/entities/`) keeps a **Copy** of every **Account**, and Account (a Platform App) keeps a Copy of each of its **Legal Entities**. Holidays, the only External App so far, only _puts_ an Event on the platform's Bus ([ADR 0028](../adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)). This note gathers the facts and the options. It decides nothing: the decisions belong to the follow-on grilling ticket.

Sources are this repo at `30912cc` (main), SST 4.17.2's platform source (both `package.json` files pin `sst` `4.17.2`), and AWS's EventBridge docs.

## 1. An External App subscribing to the platform's Bus

### What exists today

- **The Bus** is one Classic `sst.aws.Bus("Bus")` per stage, real AWS even under `sst dev` (`infra/bus.ts`).
- **The platform publishes its name and ARN** on every stage under `/poc/<stage>/platform/bus/name` and `/…/bus/arn` (`infra/platform.ts`, `publishBus()`; names from `platformBusParameters` in `packages/auth/src/infra.ts`). These names are on the contract list (`packages/frame/README.md`, "Deploy-time").
- **`platformBus({ stage })`** (`packages/auth/src/platform-links.ts`) reads them back and returns an `sst.Linkable("Bus")` with `name` and `arn`, whose `include` grants **only** `events:PutEvents` on that ARN (`busPublishActions` in `packages/auth/src/infra.ts`). It is built for announcing, and ADR 0028 says to link it "only to what announces". Holidays links it to `HolidaysSync` alone (`external/holidays/infra/sync.ts`).
- **The platform's receivers** use `declareBusSubscriber` (`infra/subscriber.ts`): `bus.subscribe(...)` filtered on `source` only, Lambda `retries: 2`, an `<Name>FailedEvents` SQS queue (14 days) that is both the rule target's DLQ and the Lambda's on-failure destination, plus a queue policy letting `events.amazonaws.com` send from that rule's ARN. `declareSubscriber` (`infra/database.ts`) wraps it for an App with a database: VPC, 30 s timeout, RDS certificates, `<APP>_DATABASE_MIGRATION` so it updates after migrations, optional Nudge links and the Bus (`publishes`).
- **Nothing lets another SST app subscribe.** No External App has a subscriber, and nothing in `@poc/auth/platform-links` returns the Bus for subscribing.

### How SST and AWS allow it

- **SST can subscribe to a bus it didn't create.** `sst.aws.Bus.subscribe(name, busArn, subscriber, args)` is a static method: "Subscribe to an EventBus that was not created in your app with a function" (`.sst/platform/src/components/aws/bus.ts`, around line 361, SST 4.17.2; docs: <https://sst.dev/docs/component/aws/bus#static-subscribe>). It parses the bus name from the ARN and builds a `BusLambdaSubscriber`: a `cloudwatch.EventRule` on that bus, an `EventTarget`, and a `lambda.Permission` for principal `events.amazonaws.com` (`bus-lambda-subscriber.ts`, `bus-base-subscriber.ts`). `sst.aws.Bus.subscribeQueue(name, busArn, queue)` does the same for SQS. `sst.aws.Bus.get(name, busName)` references an existing bus too.
- **Same account needs no bus resource policy.** Holidays deploys "the platform's AWS account, region, … under its own app name" (`external/holidays/sst.config.ts`). AWS: a resource-based policy is how "you can allow `PutEvents`, `PutRule`, and `PutTargets` API calls from another account" (<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-event-bus-perms.html>). In one account the rule is just a resource the External App's deployer creates on the platform's bus, so the External App's own Pulumi state owns a rule on a bus the platform's state owns.
- **The subscriber Lambda needs no IAM on the Bus.** EventBridge invokes it through the `lambda.Permission`. So `platformBus()`'s `PutEvents` grant is irrelevant for receiving, and linking it to a subscriber would grant a publish right the subscriber may not need.
- **Quotas.** Classic buses: 300 rules per bus (adjustable), 5 targets per rule (fixed) (<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-quota.html>). Today's platform rules per stage are a handful (Worker, Account, Home, Access, Inbox, Service, the Nudge forwarder in `infra/realtime.ts`).
- **Removal order.** DeleteEventBus: "All rules associated with this event bus need to be deleted" (<https://docs.aws.amazon.com/eventbridge/latest/APIReference/API_DeleteEventBus.html>). An External App's rule on a stage's Bus may block the platform's `sst remove` of that stage until the External App's stage is removed first (Holidays' publish-only design never had this coupling). Worth confirming against Pulumi's delete behaviour before relying on it.
- **Under `sst dev`** an SST Function runs on the laptop through SST's dev bridge, as `HolidaysSync` already does (`external/holidays/README.md`, Shell mode). So a dev subscriber in the External App's own `sst dev` would receive the personal stage's Events, as the platform's subscribers do (`docs/development.md`, Events). With the External App's `sst dev` off, Events matched by its rule go to a stub that drops them, as the platform's do.

### What the platform would have to publish or allow (options)

- **A. Reuse the published ARN.** The External App reads `/poc/<stage>/platform/bus/arn` (already contract) and calls `sst.aws.Bus.subscribe`. Needs a vendored helper that returns the ARN without the `PutEvents` grant (e.g. a `platformBusArn()` or a `subscribe` helper beside `platformBus()` in `@poc/auth/platform-links`), plus a copy of `declareBusSubscriber`'s failure queue, as Holidays copies `declareAppDatabase` into `external/holidays/infra/database.ts`. No new platform resource; a new contract item (what the helper returns).
- **B. The platform owns the subscription.** The platform's `infra/` declares the rule and targets a queue or Lambda ARN the External App publishes to SSM. Keeps every rule on the Bus in the platform's state (no removal coupling), but the platform deploy then depends on an External App's deploy, the reverse of ADR 0025's direction.
- **C. The platform forwards to an External App's own bus or queue** (a rule whose target is another bus/SQS). Decouples lifetimes; adds a resource per App, needs an IAM role for a bus target, and is more infra than Holidays has.

Each new AWS resource or IAM principal in `infra/` needs the user's go-ahead (CLAUDE.md). The review rule in ADR 0025/0028 ("puts Events on the Bus only through `platformBus()`, only from what announces") says nothing about subscribing yet.

## 2. How Account receives Events, and what it takes to receive an External App's

### Today

- `infra/account.ts` declares `AccountSubscriber` with `sources: [workerSource, settingsSource]`, `publishes: true` and the FGA links.
- `packages/account/db/subscriber.ts` is `subscriberHandler({ connection: () => Resource.AccountDatabase, receive })`.
- `packages/account/app/data/receive.server.ts`: `Email changed` goes to `moveOwnerEmail`; a Worker Event goes to `applyToCopy(db, "workerCopies", {...})` and, if the Copy changed, a best-effort `worker` Nudge on Account's topic; any other source is ignored.
- `applyToCopy` (`packages/events/src/server/copies.ts`) inserts unknown ids, overwrites only on a higher `version`, never deletes, and returns whether it changed the row. That is ADR 0014's ordering-by-`version` guarantee.

### What filters out an External App's record Event today

`packages/events/src/server/subscriber.ts` and `src/index.ts`:

- `parse` looks up `detailSchemas[detailType]` and **throws** if the envelope's `source` differs from the one registered for that `detail-type`. An unknown `detail-type` is logged and acknowledged.
- `subscriberHandler` hands `receive` only `ReceivedEvent = Event | EmailChangedEvent`, where `Event = AccountEvent | WorkerEvent`, and `isRecordEvent` knows only `accountDetailTypes` and `workerDetailTypes`. Anything else (e.g. `Sync finished`) is acknowledged with "no Copy is kept of it".
- `reseed` (`src/server/reseed.ts`) hard-codes the `accounts` and `workers` tables; `writeAndAnnounce` takes an `OwningAppEvent` (Account, Worker, Note added).

### What receiving `poc.entities` would take (facts, not a plan)

1. **Shapes in `@poc/events`**: an `entitiesSource` (e.g. `poc.entities`), `detail-type`s for the four kinds, a `legalEntityRecord` zod schema carrying the whole record with `archived` and `version` (ADR 0014's rule: whole record after the write, its Author, its own ULID), registered in `detailSchemas`. Entities vendors `@poc/events` from one platform commit (`scripts/pack-poc.ts`' `PACKAGES` already includes `events`).
2. **Widening the receive path**: `Event`/`isRecordEvent` (or a separate predicate) so `subscriberHandler` hands Legal Entity Events to `receive`; every existing receiver (Worker, Home, Access, Inbox) must then still ignore them, since they filter on `source` in their rule and would only see `poc.entities` if added to their `sources`.
3. **Account**: a migration adding a Copy table (e.g. `legal_entity_copies`, grants for `account_app` to insert and update only, ADR 0014), a branch in `receive.server.ts` calling `applyToCopy`, and `entitiesSource` in `infra/account.ts`' `sources`. A new Nudge `kind` would be needed for Account's pages to refetch (ADR 0016's Nudge `kind` is `worker` or `account`).
4. **Ordering across deploys**: the subscriber takes `ACCOUNT_DATABASE_MIGRATION`, so it updates after the Copy table exists; an Event arriving earlier throws and is retried (`packages/events/README.md`, "Ordering with migrations"). Account's subscribing to a source nobody publishes yet is harmless, so Account can deploy first.

### Contract level and floor (ADR 0024, ADR 0028)

- `packages/frame/README.md` lists "**Events an External App publishes** … An Event's shape changes only by adding fields, and a change that can't is a new `detail-type`, so an Event never moves the Contract floor." Entities' Legal Entity Events would join that list.
- **Events an External App receives are not on the list today.** Account's Events would become contract for Entities: a stale vendored `@poc/events` must keep parsing them. ADR 0014's rules already make that safe: shapes only expand, unknown fields are stripped by zod, an unknown `detail-type` is logged and acknowledged, and a non-additive change is a new `detail-type`. So adding them is additive and moves neither the Contract level nor the floor; the list (and possibly ADR 0028's wording) would need to say so.
- One trap: a stale snapshot validates against its own schema, so a field Account later _requires_ would be fine, but Account must never tighten a field Entities' snapshot parses (e.g. `ownerEmail` stays `nullish`). That's the existing rule.
- Because `parse` throws on a known `detail-type` from the wrong `source`, the platform and Entities must agree on `entitiesSource` from the first vendoring.

## 3. Filling a new Copy for records that already exist

### What exists

- **No replay, reconcile or backfill of Copies exists.** ADR 0014, Consequences: "There are no alarms yet, and no way to resync a Copy." `<App>FailedEvents` is "for inspection only: nothing replays it".
- **`account-reconcile` is about FGA tuples, not Copies.** `packages/account/app/data/account-reconcile.test.ts` tests `reconcileTuples` from `@poc/fga/server` (run by hand as `npm run fga:reconcile`, `docs/development.md`, "Repairing drift"; ADR 0034, "Drift is repaired by hand").
- **The precedent for "every existing record" is the tuple backfill migration**: `packages/account/db/migrations/2026121700_backfill_tuple_outbox.ts` enqueues every Account (Archived too) into the tuple outbox; the migrator drains after migrating, the sweep catches the rest (ADR 0034, "The backfill is a migration"; `packages/db/README.md`).
- **Copies are otherwise seeded**: `seedCopy` (`packages/events/src/server/copies.ts`) fills a Copy from the owning App's exported seed list (`@poc/<app>/seed`), at `version 1`, never rolling back an Event-moved row (Home's `db/seed.ts`, Account's `db/seed.ts`). Seeds run only off production (`SEED`, `packages/db/README.md`). Entities can't import `@poc/account/seed`: `account` isn't in `PACKAGES`, and `external/` can't reach `packages/` across its lockfile (ADR 0025, 0029).
- **A reseed's Events** go out only for rows it changes; inserted or untouched rows announce nothing (`reseed`, `packages/db/README.md`, "Seeds").

### Options for Accounts that predate Entities

- **A. An Account migration that enqueues an Event for every Account**, as the tuple backfill does, published by the migrator after the migrations and the sweep after. Because `applyToCopy` inserts a missing id whatever its `version`, re-announcing the current record at its current `version` fills a new Copy and changes nothing in an up-to-date one. Side effects on the platform's other receivers if it goes out as `Account changed`:
  - Inbox notifies nobody when `by.id === "system"` (`notificationsAbout`, `packages/inbox/subscriber/wording.ts`).
  - Worker and Home would see no change (same `version`), and nudge nobody.
  - **Access** looks up every Owner's email in Auth0, one Event at a time (reserved concurrency 1), and **creates a User for any Owner missing** (on `qa`, sending a Change Password email) (`packages/access/README.md`, "Owners' Users"). A full re-announce is a burst of Management API calls and could resurrect deliberately deleted Owners.
  - Ordering: Entities' rule must exist **before** the migration publishes, or the Events go nowhere; and the migration runs on every stage once, so a stage where Entities isn't yet deployed loses its backfill.
- **B. A new `detail-type`** (e.g. `Account announced`/snapshot) or a distinct `source` that only Entities' rule matches. Existing receivers ignore it (not a record Event to `subscriberHandler`; Access/Inbox filter by `source`). Avoids Access's side effects; costs a contract addition.
- **C. A hand-run script per stage** (as `fga:reconcile` is), publishing a snapshot of every Account once Entities is deployed. Fits the ordering problem (run after both deploy) and doubles as the missing "resync a Copy" tool; nothing schedules it.
- **D. EventBridge archive and replay.** An archive holds only events received after it's created, and replay can target "specific rules on the event bus" (<https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-archive.html>). Useless for Accounts announced before an archive existed; a seed-inserted Account was never announced at all. Adds a cost and a resource.
- **E. Entities asks Account directly** (an HTTP endpoint). No precedent: ADR 0010/0014 share data only by Events into Copies.

The reverse direction has no backfill problem in production: no Legal Entity exists before Entities ships. Off production, Account's Copy of seeded Legal Entities can't use `seedCopy` from Entities' seed (Account can't import `external/`), so Entities' seed would have to announce, or Account's seed hold its own list.

## 4. The outbox, or writing Events in the write's transaction

- **Platform Apps** write a record, its Change and its Event in one transaction (`writeAndAnnounce`, `packages/events/src/server/announce.ts`), drain after the commit within ~2 s, and back it with `<App>OutboxSweep` (ADR 0014; `declareOutboxSweep` in `infra/database.ts`; daily while `minCapacity` is `0 ACU`, every minute otherwise). That is what makes ADR 0014's guarantee ("a write that commits always reaches every Copy eventually").
- **ADR 0034's outbox is a different one**: the _tuple_ outbox, trigger-filled, for FGA tuples. It matters to Entities only if Entities writes tuples; ADR 0036 has an External App ask FGA itself, read-only (Holidays' `holidaysFga`).
- **Holidays has no outbox** (ADR 0026, ADR 0028, `external/holidays/README.md`): `HolidaysSync` publishes once with `eventBridgePublisher` after committing, retries off, and only logs a failure. A lost `Sync finished` costs one Notification. ADR 0028 anticipates the change: "When Holidays sends Holidays to Account, the outbox it gains carries this Event too."
- **For a Copy, publish-once loses data**: a lost `Legal Entity changed` leaves Account's Copy stale until the next write to that Legal Entity (ADR 0014's "Considered Options" rejects publishing straight after the commit for exactly this). So Entities would need the outbox to meet ADR 0014's guarantee. What it would take: the outbox table (copied migration, `2026121000_create_account_outbox` as the model; the only table `<app>_app` may delete from), `writeAndAnnounce` or its equivalent widened past `OwningAppEvent`, a drain after each write in Entities' server (linked to `platformBus()`, which grants exactly `PutEvents`), and an `EntitiesOutboxSweep` cron (copying `declareOutboxSweep`; reaching EventBridge through the platform's NAT, as `HolidaysSync` does). `@poc/events/server` is already vendored with `@poc/history` and `@poc/db`.

## 5. Isolation and the vendored `@poc/stub`

- **Isolation receives nothing.** "An Isolated App's writes still publish their Events, to your personal stage's Bus, but it receives none" (`docs/development.md`, Isolation and Events). Its Copies don't move.
- **`@poc/stub` has no EventBridge.** It is the OIDC provider, the sign-out/Impersonation records and the Impersonation lookup only (`packages/stub/README.md`). The platform's e2e adds EventBridge in `packages/e2e/stub/events.ts` through `answer(ctx)`, routing by `source` to real subscriber handlers; that part isn't in `@poc/stub` and isn't vendored.
- **ADR 0029, Consequences**: "An External App's e2e covers only what Isolation can do: it hears no Events and sends no Notifications". Holidays' e2e confirms "Holidays hears no Events and announces none" (`external/holidays/README.md`).
- **Platform e2e doesn't run External Apps**: "Holidays doesn't run here, so a test puts a hand-made Event on the stub's `PutEvents` itself" (`packages/e2e/README.md`, Events). Account's Copy of Legal Entities could be tested there the same way.
- So in Entities' Isolation and e2e, its Copy of Accounts holds only what its seed puts there. Options: Entities' seed holds its own Account Copy rows (it can't import Account's seed list); `@poc/stub` gains a fake EventBridge (a change to a non-contract package, ADR 0029); or Entities' e2e writes Copy rows directly.
- **Nudges**: External Apps get no `Realtime` links (`platformLinks()` returns none), so Entities' pages wouldn't refetch when its Copy changes, unlike Account's (ADR 0016).

## Open questions for the grilling ticket

1. Who owns the rule on the platform's Bus: Entities' SST app (`Bus.subscribe` by ARN) or the platform's?
2. A new `@poc/auth/platform-links` helper for subscribing, and does it join the contract list?
3. Do Account's Events join the contract list as "Events an External App receives"?
4. Does Entities get an outbox and sweep in v1 (ADR 0014's guarantee), unlike Holidays?
5. How is the Copy of pre-existing Accounts filled: migration re-announce, a new `detail-type`, a hand-run script, or something else; and how is it ordered with Entities' first deploy on each stage?
6. How are Copies seeded for Isolation, e2e and each stage when neither side can import the other's seed?
7. Do Entities' pages need Nudges for Copy changes, which External Apps can't receive today?
