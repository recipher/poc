# Holidays announces each Country-year as a snapshot that replaces Entities' Copy of it

Status: Proposed

Schedules needs each **Party**'s **Working days**, so Entities needs **Holidays**, which only Holidays owns ([0010](./0010-each-app-owns-its-database.md)). So Entities keeps a **Copy** of them, fed by **Events** ([0014](./0014-apps-share-data-by-events-into-copies.md)), and Holidays announces them through an outbox, drain and `HolidaysOutboxSweep`, as any App whose records others copy does ([0044](./0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)). **But the Event isn't a record: it's a Country-year.** Every write announces the whole of each **Country-year** it touched, as one snapshot, and Entities replaces what it holds of that Country-year with it. This is a second shape of record Event beside 0014's, which carries one record after its write.

- **What a snapshot carries:** its **Country**, year and version, and only the Holidays that count, each with its name, date, **Observed date** if it has one, and **Regions** (none meaning the whole Country). **Removed** and **Dropped** Holidays aren't in it, nor are the markers, `uuid`s or History: a Holiday that comes back simply turns up in the next snapshot. Region codes are mapped from the outside source's to `@poc/ui`'s by a hand-kept table in Holidays, whose own data stays as Synced. A Holiday none of whose Regions map is left out, since no Regions would mean the whole Country.
- **Ordering:** Holidays keeps `country_years (country, year, version)`, whose row every write locks and bumps in its own transaction, a **Sync**'s Country merge and each **Administrator** write alike. Entities applies a snapshot with one upsert `where excluded.version > version`, so a duplicate or a late, older snapshot changes nothing, as 0014's per-record `version` does.
- **When:** each Administrator write announces. In a Sync, a Country-year's first successful merge announces, even with no Holidays in it; later merges announce only when something changed; a failed merge announces nothing. The detail-types are `Holidays changed`, and `Holidays announced` for the backfill `npm run announce` publishes ([0045](./0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)).
- **Held:** Entities holds a Country-year once a snapshot of it has arrived, empty or not, and keeps every one, with no pruning. A Pay period whose calculation needs a Country-year Entities doesn't hold isn't generated, and the generation says which.

## Considered Options

- **One Event per Holiday, as 0014's record Events stand.** No new shape or helper, but a first Sync or a backfill is about 3,500 Events (against at most 248), which would need the Inbox's rule narrowed and probably Entities' subscriber capped. Nothing would tell Entities a Country-year is complete, and a lost Event leaves its Holiday stale until it changes again. Removed and Dropped Holidays would have to travel as flagged rows.
- **Per-Holiday Events for writes and per-Country-year snapshots for the backfill**: cuts the backfill but not a first Sync, and leaves the purge nothing to announce ([0056](./0056-holidays-purge-reaches-entities-copy-by-announcing-each-country-year-again.md)).

## Consequences

- A Copy is right after any one snapshot of a Country-year, and a write to one Holiday sends up to about 48.
- `InboxSubscriber`'s rule narrows to `Sync finished`, so it no longer hears every `poc.holidays` Event, and Entities' rule widens to `poc.holidays` ([0043](./0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)). `Sync finished` moves into Holidays' outbox too ([0028](./0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)).
- `HolidaysOutboxSweep` (a Lambda, its IAM role and a cron rule) is the one new AWS resource.
- On each stage the order is: the platform, then Entities (the Copy, its receiver and rule), then Holidays (`country_years`, the outbox, announcing), then `npm run announce`.
