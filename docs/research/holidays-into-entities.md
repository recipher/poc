# How can Holidays reach Entities, as a Copy fed by Events?

Research for the ticket of that name, under the map "Map: Schedules v1". Entities needs every **Party**'s **Holidays** to work out **Working days**. Today Holidays announces only `Sync finished`, has no outbox, and Entities keeps no **Copy** of Holidays. This note sets out what it would take to follow ADRs 0043–0045, and the options. It doesn't decide: a later grilling ticket does.

Sources: the repo at `origin/main` (32a4c457), a local Holidays database Synced from HolidayAPI, and AWS's own documentation (read 2026-12-11). Each claim names its source.

## 1. What Holidays holds, and what a Copy needs

**Holidays' tables** (`external/holidays/db/migrations/2026120800_create_holidays.ts`, `…02_create_regions.ts`, `db/types.ts`, README "The database"):

| `holidays` column                          | Meaning                                                                                                     |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------- |
| `id`                                       | ULID, Holidays' own                                                                                         |
| `country`, `year`                          | alpha-2, and a check that `date` is in `year`                                                               |
| `name`, `date`, `observed`                 | the shown values. `observed` is null unless it differs from `date` (check `observed is distinct from date`) |
| `regions text[]`                           | ISO 3166-2 codes. Empty means the whole Country                                                             |
| `uuid`                                     | HolidayAPI's id. Null means the Holiday is **Added**                                                        |
| `synced_name/date/observed/regions/listed` | what the last **Sync** said (not a Change)                                                                  |
| `corrected`, `removed`, `dropped`          | the markers. Removed is a flag and is never deleted                                                         |
| `version`                                  | bumped by every real change (`write` in `sync.server.ts`, `write` in `app/data/holidays.server.ts`)         |
| `created_at/by`, `updated_at/by`           | audit                                                                                                       |

`regions` holds each Country's Regions as Sync took them (code, Country, name). `syncs` holds the runs. `history` holds each Holiday's Changes.

**What the map has settled a Copy must answer** (map's "Settled during charting"): a Party's non-working days are its Country's Working week, minus the Holidays kept for its whole Country, minus, if it has a Region, those kept for that Region. A Holiday counts on its Observed date if it has one, and otherwise on its date. Removed and Dropped Holidays don't count. Added and Corrected ones count as they stand. The calendar view shows Holidays, so the Copy needs their names too.

So a minimal Copy row is `id, country, year, name, date, observed, regions, removed, dropped, version`. That is about 250 bytes as JSON on average and 572 bytes at most, measured on the local data below. It doesn't need `uuid`, `synced_*`, `corrected`, Added-ness, History, `regions`' names or `syncs`. Two caveats:

- **Keep Removed and Dropped as rows, not deletes.** A Holiday comes back from both: restoring a Removed one, or a later Sync listing a Dropped one again. ADR 0014's rule is that Copies never delete and keep Archived records, so a restore finds its row. Carrying the two flags, and filtering in the calculation, keeps that rule.
- **Region names aren't needed from Holidays.** Entities already validates a Party's Region against `@poc/ui/lib/regions` (CLDR release 49; `external/entities/app/data/region-input.server.ts`). The two lists differ, though. Of the 3,670 Region codes Holidays holds locally, 294 aren't in `@poc/ui`'s list, mostly in LV, MK, LT, GT, KZ and EE. Only 6 current Holidays use one of those codes. A Party can never be given such a Region, so those Holidays would never apply to anyone. This is minor, but worth a glossary or validation note.

## 2. How many Events a Sync makes, and whether EventBridge copes

**The local data.** This is the `holidays` database in the local `poc` container, filled by real HolidayAPI Syncs.

| Year | Holidays kept (not Dropped) | Countries with any |
| ---- | --------------------------- | ------------------ |
| 2026 | 3,591                       | 248                |
| 2027 | 3,427                       | 248                |
| 2028 | 3,239                       | 248                |

(2025's 3,490 are all Dropped locally, the result of a test run.) The largest single Country-year is MY 2026, with 48 Holidays at about 13.1 KB as minimal JSON, ahead of US 2026 with 47 at about 12.9 KB.

**Writes per Sync** (`mergeCountry` in `app/sync/sync.server.ts`): one transaction per Country. Within it, each added Holiday is one insert, and each one Sync follows or Drops is one `write`, which bumps `version` and adds a Change by System. A Holiday that's unchanged, Corrected or already Dropped gets only its `synced_*` refreshed: no `version` bump, no Change. So the counts are:

- **A first Sync of a year:** about 3,200–3,600 record writes. With one Event per Holiday, that is about 3,500 Events. With one per Country-year, it is at most 249, and in practice 248.
- **A repeat Sync with nothing new:** 0 writes (the local `syncs` rows show `added 0`). With one Event per Holiday, that is 0 Events. With one per Country-year, it is 0 if Countries without a change are skipped, and 249 otherwise.
- **An Administrator's edit, Add, Remove or restore** (`app/data/holidays.server.ts`): one Holiday, so one per-Holiday Event, or one Country-year snapshot of up to 48 Holidays.

**What EventBridge allows** (Custom Event Bus – Classic, which SST's `sst.aws.Bus` is: ADR 0014):

- **Entries per PutEvents:** at most 10. The [PutEvents API reference](https://docs.aws.amazon.com/eventbridge/latest/APIReference/API_PutEvents.html) gives "Array Members: Minimum number of 1 item. Maximum number of 10 items", and the outbox's drain already batches 10 (`BATCH` in `packages/events/src/server/outbox.ts`).
- **Size:** the ticket assumes 256 KB, but AWS's docs now say otherwise. ["Calculating PutEvents event entry size"](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-putevents.html#eb-putevent-size) says: "The total request size—that is, the sum of all event entries in the request—must be less than 1 MB (1,048,576 bytes). This limit applies to the request as a whole, not to individual entries. A single event can use up to the full 1 MB if it is the only entry in the request." The size counts Source, DetailType, Detail, Resources and 14 bytes for Time, and the delivered event is somewhat larger than its entry. Either limit is far above what's needed here: one Country-year snapshot is about 13 KB at most, and a batch of 10 of them is about 130 KB.
- **Downstream size:** Entities' subscriber is buffered through SQS (`infra/subscriber.ts`). [SQS's maximum message size](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/quotas-messages.html) is "1,048,576 bytes (1 MiB)", so neither option comes near it.
- **Rate** ([EventBridge quotas](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-quota.html), Classic, `eu-west-2`): PutEvents throttles at 1,200 requests a second (adjustable), and invocations at 2,250 a second (adjustable; throttled invocations "are delayed", not dropped). There are 300 rules per bus and 5 targets per rule. The drain is serial: one transaction and one PutEvents per batch of 10. So 3,500 per-Holiday Events take about 350 calls in a row, somewhere around 10–40 s at tens of ms each, which is nowhere near the quota. That's an estimate from the code, not a measurement.
- **Cost** ([EventBridge pricing](https://aws.amazon.com/eventbridge/pricing/)): $1.00 per million custom events, and "Each 64 KB chunk of a payload is billed as one event", so a 13 KB snapshot bills as one. Delivery to a target in the same account is $0.00. A first Sync with one Event per Holiday costs about $0.0035 to publish. With one per Country-year it costs about $0.00025. SQS and Lambda add similar fractions of a cent. Cost doesn't decide this.
- **Load on Entities' cluster.** This is the real difference in scale. Lambda's SQS mapping "starts processing five batches at a time with five concurrent invocations … increases … by up to 300 more concurrent invokes per minute", up to 1,250 ([Lambda SQS scaling](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-scaling.html)). `EntitiesEventSourceMapping` sets no `MaximumConcurrency` (`infra/subscriber.ts`). A burst of 350 batches could therefore open dozens of connections to a 0–2 ACU cluster. That cluster may also be paused: a paused cluster takes about 15 s to resume, per the comment in `infra/subscriber.ts`. Aurora Serverless v2 Postgres derives `max_connections` from the maximum ACU: 189–194 at 1 ACU and 823–844 at 4 ([Aurora docs](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2.setting-capacity.html#aurora-serverless-v2.max-connections)). That leaves headroom, but setting `scalingConfig.maximumConcurrency` (2–1,000, free) on the mapping would cap it. Per-Country-year events are about 25 batches, so this hardly arises.

**The Inbox would hear every Holiday Event unless it's changed.** `InboxSubscriber`'s rule filters on `source` only, `poc.holidays` among its sources (`infra/inbox.ts`), and has reserved concurrency 1. The code assumes every `poc.holidays` Event is a `Sync finished` (`notify.ts`: `event.source !== holidaysSource` falls through to `notificationTriggers(event: Event | HolidaysEvent)`). Under either option, the platform should narrow that rule to `detailTypes: ["Sync finished"]`, which `declareBusSubscriber` already supports (`infra/subscriber.ts`). Otherwise a first Sync queues about 3,500 Events (or 248) ahead of that Sync's own Notification, and the Inbox needs code to ignore them. Changing the rule's pattern creates no new resource.

## 3. The options

### A. One Event per Holiday (ADR 0014's record Events, as they stand)

These are `poc.holidays` detail-types carrying the whole Holiday after the write, its Author, its own ULID and `before`. The kinds could be `Holiday added` and `Holiday changed`, with Remove, restore, Drop and come-back as `changed` with the flags, or a detail-type each. Each write's transaction adds its Event to the outbox: `mergeCountry`'s inserts and `write`, and the site's four writes. Entities applies them with `applyToCopy` on `version`, exactly as it does for Accounts.

- **For:** it is the established pattern: `writeAndAnnounce`, `applyToCopy` and `version` ordering are reused unchanged. Each Event is tiny. A repeat Sync with no change announces nothing.
- **Against:** a first Sync, or a backfill, is thousands of Events, which means the Inbox filter above and probably a concurrency cap on Entities. A Copy is right only once it has seen every Holiday's latest Event: a lost one leaves that Holiday stale until it next changes, or until a backfill. Nothing tells Entities that a Country-year is complete.

### B. One Event per Country-year (a snapshot)

For example `Holidays changed` with `{ id, by, country, year, version, holidays: [...] }`, the whole list including Removed and Dropped ones. It is sent once per Country transaction in a Sync that changed something, and once per Administrator write. Entities replaces its Copy's rows for that Country-year.

- **For:** at most 248 Events per Sync, each at most about 13 KB. One Event brings a whole Country-year up to date, which matches how Schedules reads the Copy (a Party's Country, over a range of years). A purge can be announced as an empty or shortened list (see §5).
- **Against:** it needs an ordering key per Country-year, and Holidays has none. Per-row `version`s can guard each row's upsert, but not a delete or replace of rows a snapshot no longer lists. A stale snapshot arriving late could then remove a Holiday Added after it. So Holidays would need, for example, a `country_years (country, year, version)` row bumped and locked in every write's transaction: one migration, and contention only between writes to the same Country-year. Two more costs:
  - `applyToCopy` handles one row, so Entities would need a "replace set if newer" helper in `@poc/events/server` or its own code.
  - It departs from ADR 0014's "Events carry the record", and the `@poc/events` docs would need to describe a second shape of record Event.

### C. Both: per-Holiday Events for writes, Country-year snapshots for backfill

Writes announce per Holiday (A). `npm run announce` publishes `Holidays announced` per Country-year: about 1,000 Events for 4 years, against about 14,000. The Copy applies each listed row with `applyToCopy`, so no Country-year version is needed if a snapshot never deletes. This cuts the backfill's volume but not a first Sync's. It also leaves the purge with nothing to announce it (§5).

### Ruled out by the ADRs (noted for completeness)

- **Entities reads Holidays' database, or calls Holidays over HTTP.** ADR 0010 and ADR 0014 rule this out.
- **Entities calls HolidayAPI itself.** It would lose every Correction, Added Holiday and Remove, and run a second licence.
- **A snapshot file in S3 that Entities reads.** It needs a new bucket and grants (go-ahead), and falls outside the Event/Copy pattern.

## 4. How both SST apps wire it, and what is new in AWS

**The platform** (root, one deploy, first on each stage):

- `@poc/events`: the new `poc.holidays` detail-types and zod shapes, in `detailSchemas`. `subscriberHandler` must hand them to `receive`: today it hands on only record Events, `Account announced` and `Email changed`, and acknowledges the rest (`src/server/subscriber.ts`). `@poc/frame`'s contract list gains "Events Holidays publishes" and "Events Entities receives". These only expand, so the Contract floor doesn't move (ADR 0024, ADR 0028, ADR 0043).
- `infra/inbox.ts`: narrow the Inbox's `poc.holidays` to `Sync finished` (§2). This is a rule pattern change, with no new resource.

**Holidays** (`external/holidays`):

- **Migrations:** an `outbox` table copied from Account's or Entities' (`2026121003_create_outbox.ts`). The role step lets `holidays_app` delete from it alone (ADR 0014). Option B also needs a `country_years` table.
- **Writes:** each Sync Country transaction and each site write adds its Events to the outbox. After the commit, the Sync Lambda drains once per Country, or once at the end of the run, inside its 15-minute budget. The site's writes `drainAfterWrite`. `Sync finished` can move into the same outbox, as ADR 0028 foresaw, which also fixes its lost-Notification case.
- **IAM on existing roles:** the site gains the `platformBus()` link (`events:PutEvents` on the Bus alone) because it now announces. ADR 0025's review rule allows this ("the function that announces"). The migrator gains it too, if it drains. These are new grants on existing principals, not new principals.
- **New AWS resources:** `HolidaysOutboxSweep` (ADR 0044) is a new Lambda, a new IAM role and a new cron rule, declared as Entities' is (`infra/database.ts`, `declareOutboxSweep` copy). **This needs the user's go-ahead.** Without it, Events left behind wait for the next write's or Sync's drain, which ADR 0044 doesn't allow for a Copied record. One way to avoid a new resource would be a cron `invoke` of the existing `HolidaysSync` Lambda in a "drain only" mode. That still needs a new schedule rule, so it still needs go-ahead.

**Entities** (`external/entities`):

- **Migration:** a `holiday_copies` table (§1), indexed on `(country, year, date)`. It needs no new role grants: `entities_app` already inserts and updates every table.
- **`receive`** (`app/data/receive.server.ts`) also takes `poc.holidays`, with `applyToCopy` for A or a set-replace for B. It ignores `Sync finished`.
- **The rule:** `EntitiesEvents`' pattern goes from `source: [accountSource]` to `[accountSource, holidaysSource]`, ideally with `detail-type` limited to the Holiday ones (`infra/subscriber.ts`). Same rule, same queue, same Lambda, so **no new AWS resources or principals**. Optionally, set `maximumConcurrency` on `EntitiesEventSourceMapping`, which is a property change.
- Both External Apps re-vendor `@poc/events` from a platform commit that carries the shapes (`npm run vendor`).

**Order per stage** (ADR 0043's "listen first"): platform, then Entities (Copy table, receive, rule), then Holidays (outbox, announcing), then Holidays' `npm run announce`. An Event announced before Entities' rule exists is lost to it, and the outbox can't rescue it.

## 5. Backfill, and the licence purge

**Backfill (ADR 0045).** Holidays gains a fifth kind, `Holiday announced` (or `Holidays announced` per Country-year), carrying the whole record at its current `version`, and `npm run announce` publishes it for every Holiday, Removed and Dropped included. It is run by a person through Session Manager on deployed stages, or under `sst shell` locally, as Account's is (`packages/account/db/announce-script.ts`: `sst shell` gives the `Bus` link, and `PGHOST` points at a port forward). Volume: about 14,000 Events, or about 1,400 PutEvents calls, for 4 years with one per Holiday; about 1,000 Events with one per Country-year. Both take minutes at most and cost cents. It is safe to repeat because the Copy applies by `version`. It needs no AWS resources: it uses the runner's own credentials. As with Accounts, rerunning it also repairs a Copy that a failure queue left stale.

**The purge (ADR 0030) reaches the Copy too, and nothing handles that yet.** `npm run purge` deletes every Synced Holiday with its History, because HolidayAPI's terms require deleting everything we took. A Copy in Entities is more of that data. Today the purge announces nothing, and Copies never delete (ADR 0014). `entities_app` may delete only from its outbox. Some ways to close it:

1. The purge announces a `Holidays purged` Event, and Entities' `receive` deletes those rows. This needs a delete grant on `holiday_copies`, an exception to ADR 0014 like ADR 0030's.
2. Under option B, the purge announces each Country-year's remaining list, and the replace removes the rest. This needs the same delete grant.
3. The purge's runbook adds a step that deletes Entities' Copy by hand, as the cluster owner through Session Manager. This needs no grant, but it is manual.

Whichever is chosen, ADR 0030 and Holidays' "Licence lapsed" runbook need amending. Live Schedules built from purged Holidays are a separate question.

## 6. Isolation, seeds and e2e without the Bus

- **Isolation:** neither App hears Events (ADR 0043's consequence). Holidays' Isolated Sync "announces nothing" (README "Isolation"). With an outbox, its rows would wait locally, as Entities' do. Entities' Copy holds only what its seed puts there.
- **Seeds:** Holidays seeds **no** Holidays on any stage (README "The database"), so nothing flows from a reseed. Entities would need a hand-kept fixture Copy of Holidays for its seeded Parties' Countries, as it keeps `db/seeded-accounts.ts` for Accounts: GB (and its Regions), NL, IE, DE, and the seeded Accounts' Countries. `seedCopy` forces `archived: false, version: 1` (`packages/events/src/server/copies.ts`), so it fits a Copy only if `holiday_copies` has an `archived` column. Otherwise Entities would use a small helper of its own, or a generalised one. Without a fixture, every seeded Schedule in dev and `qa` would see no Holidays until a Sync and an announce have run.
- **Entities' e2e** already feeds its Copy by calling `receive` with a hand-made Event (`external/entities/e2e/database.ts`, an `Account archived`). Holiday Events would go in the same way, so a spec can give a Party a Holiday on a known date.
- **Holidays' e2e** links no Bus. Like Entities' e2e, its writes' Events would sit in `holidays_e2e`'s outbox, and each drain would log that it couldn't publish. Unit tests use `memoryPublisher`.
- **The platform's e2e** doesn't cover External Apps (ADR 0029). The narrowed Inbox rule is tested from the platform's side, as `Sync finished` is now.

## Summary for the grilling

- **Per-Holiday Events (A) are the existing pattern with no new shapes of helper.** They cost about 3,500 Events on a first Sync or backfill, which needs the Inbox narrowed and probably Entities' mapping capped.
- **Per-Country-year snapshots (B) are about 14× fewer on a first Sync and handle deletes**, but they need a Country-year version table and a set-replace Copy helper, and they bend ADR 0014's record-Event shape.
- **Either way:**
  - **New AWS resources (go-ahead needed):** only `HolidaysOutboxSweep` (a Lambda, its IAM role and its cron rule).
  - **Changes to existing resources:** Entities' rule pattern, the Inbox's rule pattern, and `events:PutEvents` grants for Holidays' site and migrator.
  - **Database only:** Holidays' outbox and Entities' Copy are migrations.
- **Open questions beyond the ticket:**
  - how the purge reaches the Copy;
  - which years the Copy holds;
  - the 294 HolidayAPI Region codes `@poc/ui` doesn't know;
  - EventBridge's documented PutEvents limit is now 1 MB per request, not 256 KB.
