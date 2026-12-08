# Where Page views are stored

Research for [#326](https://github.com/recipher/poc/issues/326), part of the map [#325](https://github.com/recipher/poc/issues/325). Researched 2026-12-08 against AWS's CloudWatch Logs, Firehose, Athena and Aurora docs and pricing pages, SST's docs, PostHog's docs and pricing page, and this repo's infra (`infra/database.ts`, `infra/shell.ts`) and ADRs 0010, 0011, 0012, 0020 and 0030.

Terms are the Platform glossary's: a **Page view** is a User arriving at a Location in an App during a Session. A **Trail** is every Page view of one Session, in order.

## Answer

- **Recommend a Postgres table: Aurora Serverless v2 on deployed stages, the Docker Postgres locally and in e2e**, declared through `declareAppDatabase` like every other App's database. It is the only candidate that meets all of these at once:
  - the main reads, one Session's Trail in order and a User's Sessions, are indexed SQL lookups that answer in milliseconds;
  - it can delete one User's rows exactly, and at once;
  - it stays in `eu-west-2`;
  - it runs unchanged under `sst dev`, `npm test` and `npm run e2e`;
  - it needs nothing new in infra.
- **CloudWatch Logs** is cheap and easy to write to, but every read is an asynchronous Logs Insights scan, and **it can't delete one User's Page views**: the API deletes only whole log streams and log groups, or ages data out by retention. It also has no local equivalent.
- **Firehose to S3, queried by Athena** is built for analytics. Data arrives after a buffer, each read is a seconds-long Athena query, and deleting one User's data needs Iceberg tables and their upkeep. Nothing runs locally.
- **PostHog Cloud EU** is the strongest at cross-User analytics. But PostHog says its query API is not for production or customer-facing reads. It is in Frankfurt, not `eu-west-2`. Deleting a person's events takes up to a week or more. And PostHog has no supported local or e2e setup.
- **Analytics isn't ruled out.** The same rows can later be forwarded or exported to PostHog or S3 for cross-User questions. Choosing an analytics tool is the map's open question, "Product analytics on top of Trails", and it doesn't need to be the store of record.

## The criteria at a glance

|                                     | Postgres (Aurora / Docker)                                 | CloudWatch Logs + Insights                                        | Firehose → S3 + Athena                                           | PostHog Cloud EU                                                               |
| ----------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| One Session's Trail, in order       | Indexed `SELECT … ORDER BY`, ms                            | Async query, scans the time range                                 | Athena query, seconds; visible only after the buffer             | HogQL via `/query`, "not recommended" for app use                               |
| A User's Sessions                   | Indexed `GROUP BY`                                         | `stats` query, scans the time range                               | Athena `GROUP BY`                                                | HogQL                                                                          |
| Cross-User analytics (secondary)    | SQL; fine at low volume; export later                      | Insights queries, pay per GB scanned                              | Strong                                                           | Strongest: funnels, paths, dashboards                                          |
| Cost, low to moderate volume        | Pennies of storage; compute only while awake               | ~$0.50/GB ingest + $0.005/GB scanned (US East)                    | ~$0.029/GB (5 KB minimum per record) + $5/TB scanned, 10 MB minimum | Free to 1M events a month                                                     |
| Residency                           | `eu-west-2`                                                | `eu-west-2`                                                       | `eu-west-2`                                                      | Frankfurt (EU)                                                                 |
| Retention                           | Our own job                                                | Per log group, fixed values                                       | S3 lifecycle                                                     | 1 year free, 2 years paid                                                      |
| Delete one User                     | `DELETE … WHERE user = …`, immediate                       | **Not possible** per event                                         | Needs Iceberg + Athena `DELETE`                                   | Async batches at weekends                                                       |
| Local dev and e2e (Docker)          | The existing container                                     | None                                                              | None                                                             | None supported                                                                 |
| SST v4 fit                          | `sst.aws.Aurora` via `declareAppDatabase`, already in use  | Pulumi `aws.cloudwatch.LogGroup`                                  | Pulumi Firehose, Glue and Athena resources                       | Secret plus SDK; no component                                                  |

## 1. CloudWatch Logs with Logs Insights

**Reading a Trail.** You can't look a Session up by key. Reading one means a Logs Insights query: `StartQuery` returns a `queryId`, and you poll `GetQueryResults` for the rows ([StartQuery](https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_StartQuery.html)). A query is billed on "the amount of uncompressed log data scanned" ([Analyzing log data](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/AnalyzingLogData.html)), over the whole time range it names, unless field indexes narrow it ([same page](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/AnalyzingLogData.html)). Limits:

- `StartQuery` is throttled at 10 calls a second per account and Region ([quotas](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/cloudwatch_limits_cwl.html)).
- An account can run 100 queries at once.
- A query can return at most 100,000 events ([StartQuery](https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_StartQuery.html)).

That's workable for an occasional Administrator lookup. It isn't a page load, though: the Service App's loader would start a query and poll it, and the cost and latency grow with the Shell's total traffic, not with the one Session's size.

**Writing.** `PutLogEvents` takes batches of up to 1 MB, at 5,000 calls a second per account ([quotas](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/cloudwatch_limits_cwl.html)). It rejects events timestamped more than 14 days in the past ([log groups and streams](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Working-with-log-groups-and-streams.html)).

**Retention and deletion.** Retention is set per log group, or by account-level policies with fixed values (30, 60, 90 … days). Data past retention is "typically" deleted within 72 hours ([log groups and streams](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/Working-with-log-groups-and-streams.html)). The API has `DeleteLogGroup` and `DeleteLogStream` but **no operation that deletes individual log events** ([API actions](https://docs.aws.amazon.com/AmazonCloudWatchLogs/latest/APIReference/API_Operations.html)). Erasing one User means either a stream per User, which complicates writing and querying, or waiting for retention.

**Cost.** AWS's published examples give $0.50 per GB ingested (Standard), $0.25 (Infrequent Access) and $0.03 per GB-month archived. The free tier is 5 GB a month across ingestion, storage and Insights scanning ([CloudWatch pricing](https://aws.amazon.com/cloudwatch/pricing/)). The examples are US East's; AWS says prices vary by Region, so check `eu-west-2` in the calculator. At a few hundred bytes per Page view, this is cents a month at our volumes.

**Local and e2e.** There is no CloudWatch Logs in Docker short of a third-party emulator. Tests and e2e would need a stand-in store behind an interface, so they would never exercise the real reads.

**SST fit.** No SST component exists. You would declare a Pulumi `aws.cloudwatch.LogGroup`, and link the Shell (to write) and the Service App (to query) with IAM permissions.

## 2. A Postgres table (Aurora Serverless v2, Docker locally)

**Reading a Trail.** `SELECT … WHERE session = $1 ORDER BY at` on an index of `(session, at)`, and `SELECT session, min(at), max(at), count(*) … WHERE user = $1 GROUP BY session` on `(user, at)`. These are point lookups that answer in milliseconds whatever the table's size. Loaders read through the App's `app/data` factory, as the repo's conventions require.

**Writing.** One `INSERT` per Page view from the Shell's server, best-effort. A batch from the browser (`sendBeacon`) is possible, which the delivery-path ticket can decide.

**Retention and deletion.** Both are plain SQL: `DELETE … WHERE user = $1`, which takes effect at once, and a scheduled `DELETE … WHERE at < now() - interval '…'`. By convention `<app>_app` never deletes ([`packages/db/README.md`](../../packages/db/README.md)), so purging is either:

- a narrow exception made in the role step, as the outbox already has; or
- a job or script that runs as the owner, as Holidays' purge does ([ADR 0030](../adr/0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md)). As ADR 0030 notes, Aurora's automated backups keep deleted rows until their retention period ends.

**Residency.** The cluster is in the stage's region, `eu-west-2`.

**Cost.** Off production, a cluster scales from 0 ACU and pauses after 30 minutes idle ([ADR 0011](../adr/0011-aurora-serverless-over-pg-in-a-vpc-with-docker-locally.md), `infra/database.ts`). At 0 ACU it bills only storage. SST's docs say "If you set a `min` of 0 ACUs, the database will be paused when there are no active connections" ([SST Aurora](https://sst.dev/docs/component/aws/aurora/)). AWS lists Aurora Serverless v2 at $0.12 per ACU-hour and storage at $0.10 per GB-month, Aurora Standard, US East ([Aurora pricing](https://aws.amazon.com/rds/aurora/pricing/)). Page views happen only while someone is using the Shell, when the other Apps' clusters are awake too, so the extra cost is one more small cluster's active hours. Two costs to note:

- A write to a paused cluster waits about 15 s for it to resume. That's harmless for a best-effort write that nothing awaits, but the write must be fire-and-forget.
- A write per Page view keeps the cluster awake for as long as anyone is browsing.

**Local and e2e.** This works unchanged. The App's database is one more database and role in the existing Docker container, and `npm run e2e` recreates `<app>_e2e` on every run ([docs/development.md](../development.md)). So e2e can assert on a Trail with a query.

**SST fit.** `declareAppDatabase` already provisions the cluster, link, migrator and migration ([`infra/database.ts`](../../infra/database.ts)). The cost is that the owning App's server joins the stage's private subnets. The Shell currently doesn't (ADR 0011: "the Shell, Access and Service, which have no database, stay out"). It would then reach Auth0 through the NAT instance, as Worker and Account already do.

**Ownership (for a later ticket).** ADR 0010 says only the owning App reads its database. The Shell writes Page views, and the Service App reads them. So either the Shell owns the table and serves reads to the Service App's server, or the Service App owns it and the Shell hands Page views to it. Both keep ADR 0010. Which App owns the table is a question about the delivery path, not about the store.

**Analytics.** SQL `GROUP BY` over Page views answers "usage per App" at our volumes. Funnels and paths at scale would come from exporting or forwarding rows to an analytics tool later.

## 3. Kinesis Data Firehose to S3, queried by Athena

**Reading a Trail.** Only through Athena: SQL that is billed at $5 per TB scanned, with a 10 MB minimum per query ([Athena pricing](https://aws.amazon.com/athena/pricing/)). It runs asynchronously, and seconds is typical. Partitioning by date keeps scans small, but a lookup by Session or User still scans a whole partition. Records also land only after Firehose's buffer, 300 s by default for S3. Zero buffering exists, but it isn't available with dynamic partitioning, and intervals under 60 s use multipart upload, which costs more S3 PUTs ([buffering hints](https://docs.aws.amazon.com/firehose/latest/dev/buffering-hints.html), [buffering for dynamic partitioning](https://docs.aws.amazon.com/firehose/latest/dev/buffering.html)).

**Deletion.** Plain objects in S3 can't be edited, so deleting one User means rewriting files. The managed route is Firehose's delivery to Apache Iceberg tables, which "can automatically apply insert, update, and delete operations". In self-managed Iceberg tables, "you manage all the table optimizations such as compaction, and snapshot expiration" ([Firehose to Iceberg](https://docs.aws.amazon.com/firehose/latest/dev/apache-iceberg-destination.html)). Retention for plain objects is an S3 lifecycle rule.

**Cost.** Direct PUT ingestion is $0.029 per GB, "billed per GB ingested in 5KB increments", so each small Page view bills as 5 KB. Dynamic partitioning adds $0.020 per GB and $0.005 per 1,000 objects ([Firehose pricing](https://aws.amazon.com/firehose/pricing/)). That's small at low volume, but it has the most moving parts: stream, bucket, Glue table, Athena workgroup and results bucket.

**Local and e2e.** No local Firehose or Athena exists. As with CloudWatch, tests would use a stand-in.

**SST fit.** No SST component exists for Firehose, Glue or Athena; `KinesisStream` is Kinesis Data Streams. Everything would be Pulumi `aws.*` resources ([SST components](https://sst.dev/docs/components/)).

**Analytics.** This is its strength. Athena handles cross-User questions at any scale, and the data is open (Parquet or Iceberg).

## 4. PostHog Cloud EU

**Reading a Trail.** You can run a HogQL query with `POST /api/projects/:id/query/`, but PostHog says `/query` is for "ad-hoc and exploratory analytics". Code that runs a query more than once, or a customer-facing feature, should use Endpoints instead. Limits:

- 240 requests a minute and 2,400 an hour;
- 3 concurrent queries;
- 10 s of execution time;
- an hourly read budget that returns `429` once it's spent ([Queries API](https://posthog.com/docs/api/queries)).

Its sessions are its own: the SDK's `$session_id` times out after 30 minutes idle, and a custom ID must be a valid UUIDv7 ([Sessions](https://posthog.com/docs/data/sessions)). So our Session (the `sid`) would be an event property, not PostHog's session.

**Writing.** `posthog-node` with `host: 'https://eu.i.posthog.com'`. On Lambda it must `await client.flush()` before the handler returns, or events are lost ([Node library](https://posthog.com/docs/libraries/node)).

**Residency.** Cloud EU is "hosted on servers based in Frankfurt" ([data storage](https://posthog.com/docs/privacy/data-storage)). That is in the EU, as Novu Cloud EU already is for Notifications ([ADR 0020](../adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)), but not in `eu-west-2`. It also adds a processor for every User's browsing.

**Retention and deletion.** The free plan keeps events for 1 year, pay-as-you-go for 2 years, and the add-on packages for longer ([pricing](https://posthog.com/pricing)). Deleting a person (`DELETE …/persons/:uuid?delete_events=true`) removes events asynchronously, "during non-peak usage times (weekends on PostHog Cloud)". A request that misses a batch's cutoff, two days before, waits for the batch after ([data deletion](https://posthog.com/docs/privacy/data-deletion)).

**Cost.** The first 1,000,000 events a month are free, shared across an organisation's projects, then $0.00005 per event, falling with volume ([pricing](https://posthog.com/pricing)). Each stage would need its own project, all drawing on that one allowance.

**Local and e2e.** Self-hosting is "officially unsupported", and needs about 4 vCPU and 16 GB of RAM ([self-host](https://posthog.com/docs/self-host)). That's far heavier than the local Novu's containers (ADR 0022), and PostHog gives no guidance on testing against it. e2e would need a fake.

**SST fit.** PostHog has no SST component. It would be a key per stage in an SST `Secret`, and a project per stage, made by hand.

**Analytics.** Funnels, paths, retention and dashboards come built in. This is why it's the natural later destination for cross-User questions, not the store of record.

## Recommendation

**Store Page views in a Postgres table, in an App's own database: Aurora Serverless v2 on deployed stages and the Docker Postgres locally and in e2e (ADRs 0010 to 0012).** The main use, an Administrator reading one Session's Trail and a User's Sessions from the Service App's server, is a keyed, ordered lookup, and that is what Postgres does best. It is also the only option that deletes one User's data exactly and at once, stays in `eu-west-2`, and runs in the Docker setup that `sst dev`, `npm test` and `npm run e2e` already use, through infra that already exists.

The costs, for later tickets to settle:

- whichever App owns the table joins the private subnets;
- writes must be fire-and-forget, because a paused cluster takes about 15 s to resume;
- retention and erasure need a deleting path that `<app>_app` doesn't have today;
- the owner, Shell or Service, depends on the delivery path.

Cross-User analytics stays open: forwarding Page views to PostHog Cloud EU, or exporting them to S3 for Athena, can be added later without moving the store of record.
