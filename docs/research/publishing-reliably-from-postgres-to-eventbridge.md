# Publishing reliably from Postgres to EventBridge

Research for [#91](https://github.com/recipher/poc/issues/91), part of the map [#89](https://github.com/recipher/poc/issues/89). It feeds the grilling ticket [#94](https://github.com/recipher/poc/issues/94), which makes the choice. Researched 2026-12-05 against AWS's and PostgreSQL's own docs, microservices.io, and SST's docs for 4.x (this repo pins `sst` 4.17.2).

The bar, settled on the map: a committed write always reaches every Copy eventually; a failed or rolled-back write never announces; seconds of lag are fine.

The setting, from `infra/`: Worker, Account and Home each have an Aurora Serverless v2 Postgres 17 cluster with `min: "0 ACU"` and `pauseAfter: "30 minutes"` (`infra/database.ts`), in private subnets whose only route out is a fck-nat instance (`infra/vpc.ts`). The Apps' servers are `sst.aws.React` Lambdas in that VPC. Under `sst dev` the servers run on the developer's machine against one Docker `postgres:17` container (`packages/db/compose.yaml`), with no VPC.

## Answer

- **Every proven option is a transactional outbox, or CDC on the WAL.** Both meet the bar: an outbox row commits with the write or not at all, and logical decoding only ever decodes committed transactions. Both are at-least-once, so subscribers must be idempotent (dedupe on an Event id).
- **EventBridge Pipes can't read Postgres.** Its sources are DynamoDB streams, Kinesis, Amazon MQ, MSK, SQS and Kafka only. Pipes only fits behind something else (DMS or Debezium into Kinesis or Kafka).
- **Auto-pause decides most of this.** A cluster doesn't pause while any user connection is open, and **never pauses with logical replication on**. Any connection, even a failed one, resumes it. So logical replication/CDC, a 1-minute polling sweep, and RDS Proxy all keep a cluster awake all month. In London that's roughly $51 a month per cluster at 0.5 ACU (see [Cost](#6-cost)).
- **An outbox drained in the write's own request, after commit, has no extra moving parts and adds no wake-ups.** The gap is a crash, timeout or PutEvents failure between commit and publish. Something must sweep leftovers later, and _how that sweep is triggered_ is the real decision (§3).
- **Under `sst dev`**, outbox options work against Docker Postgres as is. CDC would need `wal_level=logical` on the container and a long-running reader, which `sst dev` has no place for.

## 1. What the bar rules out

AWS Prescriptive Guidance's [transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) names the two failures of a "dual write" (write to Postgres, then call the broker), which are exactly the bar's two halves:

> If the database update is successful but the event notification fails, the downstream service will not be aware of the change … If the database update fails but the event notification is sent, data could get corrupted.

and its rules: "**Transaction rollback**: Do not send out an event notification if the transaction is rolled back", and "**Duplicate messages** … make the consuming service idempotent by tracking the processed messages."

Ruled out by the bar, so not compared further:

- **PutEvents inside the transaction, before COMMIT.** The commit can still fail after the Event is out: a rolled-back write announces.
- **PutEvents after COMMIT with no outbox.** A crash or a failed PutEvents between the two loses the Event for good.
- **`aws_lambda.invoke` from a trigger.** Aurora PostgreSQL can invoke Lambda from SQL, Serverless included ([AWS](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/PostgreSQL-Lambda.html)). It needs the cluster to reach Lambda through a NAT or a Lambda VPC endpoint, an IAM role on the cluster, and `rds_superuser` to install. The docs say nothing about rollback. **Unconfirmed, but inferred:** an external call made mid-transaction isn't undone by a ROLLBACK, so a rolled-back write would announce.
- **`LISTEN`/`NOTIFY` as the transport.** "If a `NOTIFY` is executed inside a transaction, the notify events are not delivered until and unless the transaction is committed" ([PostgreSQL 17](https://www.postgresql.org/docs/17/sql-notify.html)). That's right for rollbacks, but only sessions that have run `LISTEN` get it. With no listener connected (a Lambda isn't), it reaches nobody, so it isn't durable. It also needs a held-open connection, which stops auto-pause.

## 2. The options compared

### A. Outbox, drained after commit, plus a sweep

The write's transaction also inserts an outbox row: Event id, type, payload and created-at. After `COMMIT`, the same request calls PutEvents with the row (one call takes up to 10 entries, [API](https://docs.aws.amazon.com/eventbridge/latest/APIReference/API_PutEvents.html)) and then marks it published or deletes it. A sweep later publishes any rows still unpublished.

- **Moving parts:** an outbox table per publishing App (a migration), the publish step in the write path, a sweep Lambda and its trigger, and the bus.
- **Latency:** the write's response waits for one PutEvents round trip. Copies are typically updated within a second or two. Leftovers wait for the sweep: up to a minute on a 1-minute schedule.
- **Failure modes:**
  - The Lambda dies, times out, or PutEvents fails after `COMMIT`. The row stays, and the sweep publishes it. The drain must be awaited before the response returns. Lambda freezes the environment when the handler returns, and "background processes or callbacks … that did not complete when the function ended resume if Lambda reuses the execution environment", maybe never ([Lambda](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtime-environment.html)).
  - PutEvents partially fails. The response's `FailedEntryCount` and per-entry `ErrorCode` say which; "You must detect unsuccessful entries and include them in a subsequent call" ([EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-putevents.html)).
  - PutEvents succeeds but marking the row fails, or the drain and the sweep race. The Event is published twice, and subscribers dedupe on the Event id. `SELECT … FOR UPDATE SKIP LOCKED` in the sweep reduces races. That's standard Postgres, not taken from a source here.
  - **PutEvents to a bus that doesn't exist returns 200, with the Event dropped and not counted in `FailedEntryCount`** ([EventBridge](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-putevents.html)). A misconfigured bus name fails silently.
  - Ordering: two concurrent writes' drains can reach the bus out of order. microservices.io's polling publisher lists "Tricky to publish events in order" ([source](https://microservices.io/patterns/data/polling-publisher.html)). A Copy that applies "latest by version/updated-at wins" doesn't care.
- **Aurora at zero:** the drain adds no wake-ups, since it runs on a connection the write already opened. The sweep's trigger decides everything (§3).
- **`sst dev`:** the App's server runs locally, so the drain runs in the local Node process against Docker Postgres. It needs AWS credentials to call PutEvents on the stage's real bus, which `sst dev` deploys. The sweep: see §3.

### B. Outbox, drained only by a poller

The same outbox table, but nothing in the write path publishes. A scheduled Lambda polls the table and publishes. This is microservices.io's [polling publisher](https://microservices.io/patterns/data/polling-publisher.html) and AWS's sample, which uses `@Scheduled(fixedDelay…)`, publishes, then deletes ([AWS](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html)).

- **Moving parts:** the outbox table, a poller Lambda in the VPC, a schedule, and the bus. The write path is simpler: it only inserts the row.
- **Latency:** the schedule's period. EventBridge Scheduler and scheduled rules go no faster than once a minute: "Cron expressions that lead to rates faster than 1 minute are not supported" ([rules](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-scheduled-rule-pattern.html)). Scheduler invokes "with 60 second precision" ([Scheduler](https://docs.aws.amazon.com/scheduler/latest/UserGuide/schedule-types.html)). That means up to about a minute, plus up to 15 s if the cluster is resuming. The map's "seconds of lag" doesn't fit this. A sub-minute poll needs a loop inside one invocation, which keeps a connection open longer.
- **Failure modes:** the same duplicates and ordering issues as A, but nothing is lost if the poller fails. The next tick retries. Scheduler is at-least-once: "at least one delivery succeeds with a response from the target" ([Scheduler](https://docs.aws.amazon.com/scheduler/latest/UserGuide/what-is-scheduler.html)). Overlapping ticks need `SKIP LOCKED` or a lock.
- **Aurora at zero:** **a 1-minute poll stops the cluster ever pausing**, because each tick connects. "Any connection resumes it" and pausing needs `pauseAfter` (30 min here; minimum 300 s) with no connections ([AWS](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html)). AWS's troubleshooting list names exactly this: "check if any applications that use RDS Data API or Lambda functions are sending frequent requests so that the instance is never idle long enough to pause." Polling less often than `pauseAfter` lets it pause, but lag grows to tens of minutes, and each tick wakes it (about 15 s; 30 s or more after 24 h paused).
- **`sst dev`:** see §3.

### C. Logical replication / CDC

Postgres decodes the WAL into a change stream, through a replication slot. Either decode the outbox table's inserts (microservices.io's [transaction log tailing](https://microservices.io/patterns/data/transaction-log-tailing.html)), or decode the business tables directly.

- **Guarantees:** "Transactions that were rolled back explicitly or implicitly never get decoded", and "Concurrent transactions are decoded in commit order" ([PostgreSQL 17](https://www.postgresql.org/docs/17/logicaldecoding-output-plugin.html)). That's the best ordering of any option. At-least-once: "in the case of a crash the slot might return to an earlier LSN, which will then cause recent changes to be sent again" ([PostgreSQL 17](https://www.postgresql.org/docs/17/logicaldecoding-explanation.html)). microservices.io: "Tricky to avoid duplicate publishing".
- **Aurora support:** supported on all current Aurora PostgreSQL versions, with `pgoutput` by default and `wal2json` available ([AWS](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraPostgreSQL.Replication.Logical.html)). Turning it on means `rds.logical_replication = 1` in a custom **cluster** parameter group, then **rebooting the writer**, with `rds_superuser` ([AWS](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraPostgreSQL.Replication.Logical.Configure.html)). In this repo that's `transform.clusterParameterGroup` in `infra/database.ts`, plus a reboot that a deploy doesn't do by itself. DMS's docs add: "These parameter changes can increase write ahead log (WAL) generation" ([DMS](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Source.PostgreSQL.html)).
- **Aurora at zero: it never pauses.** "In an Aurora PostgreSQL cluster [that] has logical replication enabled … the writer instance and any reader instances in failover promotion tiers zero and one don't automatically pause. Aurora performs a constant minimal amount of activity for checking the health of the replication connection" ([AWS](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html)). That holds whether or not anything reads the slot.
- **Moving parts:** something must hold a replication connection and read the slot continuously. A Lambda can't hold one. The candidates:
  - **AWS DMS** CDC task: Aurora Serverless **v2** is a supported CDC source (v1 is full-load only) ([DMS](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Source.PostgreSQL.html)). DMS can't target EventBridge. Its targets include Kinesis Data Streams and Kafka ([DMS targets](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Target.html)), so the chain is DMS, then Kinesis, then **Pipes**, then the bus. That's four managed pieces per publishing App, and a replication instance billed hourly ([pricing](https://aws.amazon.com/dms/pricing/)). **Unconfirmed:** whether DMS Serverless can scale to zero during CDC. The pricing page doesn't say.
  - **Debezium** (or similar) on ECS/EC2, into Kinesis or Kafka, then Pipes. A container to run and patch. Not researched further: it's a self-managed service.
  - **A scheduled Lambda calling `pg_logical_slot_get_changes()`** on the outbox's slot. It's polling again (B's latency), but with commit-order output. **Not confirmed from an AWS source** that this works on Aurora with the App's role. It needs `rds_replication`.
- **Failure modes:** an unread or abandoned slot "will prevent removal of required resources even when there is no connection using them … In extreme cases this could cause the database to shut down to prevent transaction ID wraparound" ([PostgreSQL 17](https://www.postgresql.org/docs/17/logicaldecoding-explanation.html)). AWS: "Leaving a logical replication slot inactive prevents the vacuum from removing obsolete tuples … monitor replication slots and remove inactive slots" ([AWS](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/AuroraPostgreSQL.Replication.Logical.Configure.html)). DMS slots "remain open even when the task is no longer running. Make sure to manually delete open slots" ([DMS](https://docs.aws.amazon.com/dms/latest/userguide/CHAP_Source.PostgreSQL.html)). CDC on business tables also turns schema migrations into Event-contract changes, which is awkward with ADR 0012's expand/contract migrations. CDC on an outbox table avoids that.
- **Latency:** sub-second to seconds through DMS or Debezium. No primary source gives a number.
- **`sst dev`:** Docker Postgres would need `wal_level=logical` (a `command:` override in `compose.yaml`), and something must run the reader locally. DMS can't reach a laptop. Debezium could run as another compose service, publishing to … Kinesis in AWS? Nothing in `sst dev` fits naturally, and `npm test` must need no AWS.

### D. EventBridge Pipes

Pipes' sources are "Amazon DynamoDB stream, Amazon Kinesis stream, Amazon MQ broker, Amazon MSK stream, Amazon SQS queue, Apache Kafka stream" ([AWS](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-pipes-event-source.html)). No relational database. So Pipes is never the whole answer. It's only the last hop of C (Kinesis to the bus), or of an outbox whose relay writes to SQS instead of the bus, which only adds a hop. Price: $0.40 per million requests, each 64 KB chunk billed as one ([pricing](https://aws.amazon.com/eventbridge/pricing/)).

## 3. The sweep's trigger, which is where A lives or dies

A's drain handles the normal case. The sweep only matters after a failure between commit and publish. How it's triggered decides cost and auto-pause:

1. **A fixed schedule (`sst.aws.CronV2`, EventBridge Scheduler) every minute.** Simple, and it catches everything within about a minute. But the cluster never pauses (§2B). Every 30 min or more instead lets it pause, but a stuck Event can wait half an hour or longer, which is outside "seconds".
2. **A nudge queued before the commit.** _Derived here, not from a source._ Inside the write, before `COMMIT`, send a delayed SQS message ("check the outbox in N seconds"; SQS delays go up to 15 minutes, [SQS](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-delay-queues.html)). If the send fails, abort the write: nothing is lost, and nothing announces. If the write rolls back, the nudge finds nothing. If the drain succeeded, it finds nothing. If the drain failed, it publishes. It only wakes the database shortly after a write, which already woke it (`pauseAfter` is 30 min). Costs: an SQS queue and its consumer Lambda in the VPC, plus one SQS call per write. **Gaps to grill:**
   - Nudges for many writes coalesce into many no-op sweeps.
   - If the sweep itself fails, SQS redelivers it until the queue's retention, then the DLQ. The outbox row is still there, so a later nudge or a manual run recovers it.
   - Rows can be orphaned if a nudge is lost after SQS accepted it. That's unlikely, but nothing would ever sweep them. A rare backstop schedule (daily) covers it, at one wake a day.
3. **Sweep on the next write.** Each drain also publishes older unpublished rows. That costs nothing extra, but a stuck Event waits for the next write to that App, which could be days. Fine as an addition, not alone.

Lambda's own async retries are no substitute: retries are two by default, then the event is discarded ("When an event expires or fails all processing attempts, Lambda discards it"), and "it's possible for it to receive the same event from Lambda multiple times" ([Lambda](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)).

## 4. Behaviour with Aurora at zero, summarised

From [AWS's auto-pause docs](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-serverless-v2-auto-pause.html):

- It pauses after `SecondsUntilAutoPause` (300 s to 86,400 s) with no user connections. "Administrative connections that Aurora uses for health checks aren't counted".
- It resumes on any connection, "a connection attempt that doesn't include valid credentials" included, and on Data API requests. Resuming takes "approximately 15 seconds", or "30 seconds or longer" after 24 h paused.
- Never-pause conditions that matter here: logical replication on; RDS Proxy attached; any open user connection.
- `pg_cron` jobs don't wake it, and are skipped while it's paused. A database-side scheduler can't be the sweep.

| Option                    | Wakes a paused cluster                 | Keeps it from pausing             |
| ------------------------- | -------------------------------------- | --------------------------------- |
| A + 1-minute schedule     | every minute                           | yes, always                       |
| A + pre-commit nudge      | only just after writes (already awake) | no                                |
| A + sweep on next write   | no                                     | no                                |
| B, 1-minute poll          | every minute                           | yes, always                       |
| B, poll at ≥ `pauseAfter` | every tick                             | no, but lag is tens of minutes    |
| C, any CDC                | n/a                                    | yes, always (logical replication) |

## 5. Under `sst dev` and in tests

From [SST Live](https://sst.dev/docs/live/): "When you run `sst dev`, it deploys your app and replaces the Lambda functions with a stub version", and "Any cron job or async event that gets invoked remotely will also run your local function." So a `CronV2` or SQS-subscribed sweep Lambda runs on the laptop, where it can reach Docker Postgres. `CronV2` uses EventBridge Scheduler, its `retries` default to 0 (up to 185), and "The cron job continues to run even after you exit `sst dev`" ([SST CronV2](https://sst.dev/docs/component/aws/cron-v2/)). **Unconfirmed:** what the stub does when no `sst dev` session is running, presumably failing each tick. The bus itself (`sst.aws.Bus`, a custom EventBridge bus that linked code publishes to with `PutEventsCommand`; [SST Bus](https://sst.dev/docs/component/aws/bus/)) is real AWS even under `sst dev`.

- **A and B:** work against Docker Postgres with no container changes. Under Isolation, the App runs outside `sst dev` with the stage's links through `sst shell`. A drain would still publish to the personal stage's bus, and the map allows that ("need not reach anyone").
- **C:** needs `wal_level=logical` locally and a local reader process. DMS has no local story.
- **`npm test` needs no AWS:** with an outbox, "the write inserted this outbox row in its transaction" is plain Postgres, testable with the existing local-Postgres tests. The PutEvents call sits behind a seam that's faked. CDC has no equivalent seam short of running the reader.

## 6. Cost

Prices from AWS's pricing pages; London ACU price from this repo's earlier research (`research/postgres-on-aws-with-sst`: $0.14 per ACU-hour in `eu-west-2`, from the RDS Price List).

- **EventBridge:** custom events cost $1.00 per million, each 64 KB chunk billed as one event. Delivery to a target in the same account is free. Scheduler is free for 14 million invocations a month, then $1.00 per million. Pipes costs $0.40 per million ([pricing](https://aws.amazon.com/eventbridge/pricing/)). At this app's volume, all of these round to zero.
- **Keeping a cluster awake:** the cost that matters. **Unconfirmed:** the floor an awake 0-ACU-min instance idles at. Assuming 0.5 ACU, that's 0.5 × 730 h × $0.14 ≈ **$51 a month per cluster**, so about $102 for the two publishing Apps (Worker and Account), or $153 if Home's cluster were kept awake too. Today's idle cost is near zero.
- **CDC:** that awake cost, plus a DMS replication instance per App, billed hourly (no London price captured), plus Kinesis, plus Pipes. **Unconfirmed:** exact DMS and Kinesis prices for `eu-west-2`.
- **Network:** the VPC's fck-nat already gives the Lambdas a route to EventBridge. An interface endpoint (`com.amazonaws.eu-west-2.events`) would avoid the NAT ([AWS](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-related-service-vpc.html)) at the usual hourly endpoint charge. **Flag:** that page says the newer "Custom Event Bus" uses a separate `eventsv2` endpoint service, with `events` serving "Custom Event Bus - Classic". Check which one `sst.aws.Bus` creates if an endpoint is ever added.

## 7. Trade-offs at a glance

|                                | A: drain after commit + sweep                                     | B: poller only               | C: CDC (DMS/Debezium → Kinesis → Pipes)                           |
| ------------------------------ | ----------------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------- |
| Rolled-back write announces?   | never                                                             | never                        | never                                                             |
| Committed write lost?          | no, if a sweep runs                                               | no                           | no, while the slot is read                                        |
| Duplicates                     | possible (dedupe on Event id)                                     | possible                     | possible                                                          |
| Order                          | best effort                                                       | best effort                  | commit order                                                      |
| Typical lag                    | ~1 s                                                              | ≤ ~1 min (+15 s resume)      | seconds                                                           |
| Moving parts                   | table, drain, sweep + trigger, bus                                | table, poller, schedule, bus | parameter group + reboot, slot, DMS/Debezium, Kinesis, Pipes, bus |
| Aurora still scales to zero?   | yes with a nudge or next-write sweep; **no** with a 1-minute cron | **no** at 1-minute polls     | **no**                                                            |
| `sst dev` with Docker Postgres | works                                                             | works                        | needs `wal_level=logical` and a local reader                      |
| Extra monthly cost (qa)        | ~$0 (nudge) / ~$100 (1-minute cron)                               | ~$100                        | ~$100 + DMS + Kinesis                                             |

## Not confirmed from a primary source

- That `aws_lambda.invoke` from a trigger isn't undone by a rollback (inferred).
- The idle ACU floor of an awake Aurora Serverless v2 instance with `min: 0` (0.5 assumed).
- Whether DMS Serverless scales to zero during CDC, and DMS and Kinesis prices in London.
- Whether a Lambda can read a logical slot with `pg_logical_slot_get_changes()` as a non-superuser role on Aurora.
- What a `CronV2` stub does when `sst dev` isn't running.
- Which VPC endpoint service (`events` or `eventsv2`) an `sst.aws.Bus` bus needs.
- Typical CDC end-to-end latency.
- The pre-commit nudge (§3.2) is a design derived from the sources above, not a documented pattern.
