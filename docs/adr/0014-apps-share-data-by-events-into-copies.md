# Apps share data by Events into Copies

An **App** never reads another App's database ([0010](./0010-each-app-owns-its-database.md)), yet Worker shows a **Worker**'s **Account**, Account lists its Workers, and Home counts both. So the App that owns a record announces an **Event** over EventBridge each time a write changes it, and each App that needs the record keeps a **Copy**: its own read-only table of what it reads, kept up to date by those Events. Worker and Account publish; Worker keeps a Copy of Accounts, Account keeps a Copy of Workers, and Home keeps Copies of Workers and Accounts. Access receives both, but keeps no Copy: it makes each record's **Owner** a **User** ([0017](./0017-access-makes-owners-users-from-events.md)).

**The guarantee.** A write that fails never announces, and a write that commits always reaches every Copy eventually, usually within a second or two. Delivery is at-least-once and unordered: SST's Bus is a Classic EventBridge bus, which may deliver an Event twice or out of turn, and the outbox below can publish one twice. So every receiver must be idempotent and tolerate reordering.

**Ordering by `version`.** Every Event carries the whole record after the write, its **Author** and its own ULID. Each real change bumps the record's `version`, and a Copy upserts only when the incoming `version` is higher than the one it holds, so duplicates and stale Events change nothing, and a `changed` arriving before its `added` still inserts the row. All four kinds (`added`, `changed`, `archived`, `restored`) apply the same way. `updated_at` doesn't order them: it's the transaction's start time, and overlapping writes can commit in the opposite order. Copies never delete rows and keep **Archived** records, so a restore finds its row.

**An Event's shape only expands**, as migrations do ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), because a publisher and its receivers can be a deploy apart. Fields may be added, and receivers treat them as optional and strip what they don't know. Nothing anyone still reads is renamed, retyped or removed: a change that can't be made by adding becomes a new `detail-type`. There's no schema version. A receiver logs and acknowledges a `detail-type` it doesn't know, so a publisher a deploy ahead doesn't fill its failure queue, but a known Event whose `detail` doesn't validate throws, so it's retried, never silently dropped.

**A transactional outbox, drained after the commit.** A write adds its Event to the App's `outbox` table inside its own transaction, so a rollback leaves nothing to announce. Once the transaction commits, the same request awaits a drain, which publishes everything pending (older rows included) and deletes what EventBridge accepted. It's awaited because Lambda freezes once the response is sent. A failed or slow drain (about 2 s) is logged and the write still succeeds: its Event waits in the outbox.

**The sweep** is the backstop for what a drain left behind. Each publishing App has an `<App>OutboxSweep` whose schedule follows whether the App's cluster can pause ([0011](./0011-aurora-serverless-over-pg-in-a-vpc-with-docker-locally.md)): daily at `minCapacity` `"0 ACU"`, every minute otherwise, worked out in `infra/database.ts` beside the constant. A sweep every minute would keep a pausable cluster awake, so on a stage that can pause a stuck Event normally goes out with the next write's drain, and within a day at worst. Raising production's `minCapacity` at go-live switches its sweep to every minute with no second edit.

**One subscriber per receiving App**, `<App>Subscriber`, filtered on `source` only. It writes as the App's `<app>_app` role through the App's own database link, so receiving needs no extra credentials, and it updates only after the App's migrations have run. `<app>_app` can insert and update but never delete, except the published rows of its own `outbox`. An Event that fails both retry layers (EventBridge's 24 h, then Lambda's 2 retries) lands in `<App>FailedEvents`, kept 14 days for inspection only: nothing replays it, and that Copy stays stale until the next write to the same record.

**Off production, a reseed announces its changes** like any other write, by **System**. On every deploy off production the seed puts its rows back ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)): a row it changes gets its `version` bumped and an Event in the outbox, which the migrator publishes once the seed commits. Rows it leaves alone, and rows it inserts, announce nothing. A Copy's own seed never rolls back a row that Events have moved on.

## Considered Options

- **Publishing straight to EventBridge after the commit, with no outbox**: a publish that fails after the write commits would lose the Event for good, and publishing before the commit would announce writes that then roll back.
- **Change data capture from Postgres's WAL**: it meets the guarantee, but it needs DMS, Kinesis and Pipes (Pipes can't read Postgres), and its reader keeps the cluster from ever pausing, about $51 a month per cluster.
- **A sweep every minute on every stage**: the simplest backstop, but no stage's cluster would ever pause, at the same cost.
- **A delayed SQS nudge, sent before the commit, to drain shortly after it**: a queue, a consumer and an extra call on every write, for a pattern worked out in research rather than found documented. The next write's drain and a daily sweep do the job wherever a cluster can pause.
- **Events that carry only what changed**: smaller, but a Copy would need every Event, in order, to be right. A whole record lets any one Event bring a Copy up to date.
- **Ordering by `updated_at`**: see above.
- **A separate `<app>_receiver` role for subscribers**: a second password, link and role step for little gain. The owner was too powerful, and its link doesn't exist under `sst dev`.

## Consequences

- A Copy lags its owning App by about a second, and longer when a drain fails. A User who adds an Account waits that long to see it in Worker's picker.
- An Event that fails for good is visible only in its failure queue, and its Copy stays stale until the record changes again. There are no alarms yet. A Copy of Accounts can be refilled by `Account announced` ([0045](./0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)); other Copies have no way to resync.
- Under `npm run dev`, Events go through the personal stage's real Bus to subscribers running on the laptop. With `sst dev` off they're dropped, so local Copies drift until a reseed's Events bring their seeded rows back ([development](../development.md#events)).
- Every stage creates a Bus, against a quota of 100 Classic buses per account per Region.
