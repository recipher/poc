# EventBridge with SST v4

Research for [#90](https://github.com/recipher/poc/issues/90), under the map [#89](https://github.com/recipher/poc/issues/89). Checked against SST 4.17.2, the version this repo pins: its platform source in `.sst/platform/` and its SDK in `node_modules/sst/dist/`. Also checked against `anomalyco/sst` on GitHub, which is where `sst/sst` now redirects, and against the AWS docs as of 2026-12-05.

## The short answer

- **Publish and subscribe**: `new sst.aws.Bus("Bus")` creates a Classic EventBridge bus. Link it to an App (`link: [bus]`), and the App's server gets `events:*` on that bus and `Resource.Bus.name`. `bus.subscribe("Name", { handler, vpc, link, ... })` creates one rule, one target and one Lambda per subscriber. The subscriber Lambda can sit in the stage's VPC (`vpc: network`) and link the App's `<App>Database`, like `<App>Migrator` does today.
- **`sst dev`**: subscribers run live on the developer's machine, so they reach the local Docker Postgres. The bus, the rules and a stub Lambda per subscriber are real AWS resources in the personal stage. A publish from an Isolated App also reaches that real bus. If `sst dev` isn't running, the stub swallows the event after 16 s: it is lost, and nothing retries it.
- **Delivery**: at-least-once, unordered. EventBridge retries the hand-off to Lambda for up to 24 h, and Lambda retries function errors twice within up to 6 h. Each layer can have its own DLQ. Duplicates and reordering both happen, so subscribers must be idempotent and must tolerate events arriving out of order.
- **VPC**: the current `infra/vpc.ts` needs no change. The App servers already reach `events.eu-west-2.amazonaws.com` through the fck-nat instance. An interface endpoint (`com.amazonaws.eu-west-2.events`) would take the NAT out of the publish path, for roughly $15/month per stage. Receiving events needs no route at all.
- **Cost**: $1.00 per million published events, 64 KB chunks counted separately. Delivery to Lambda in the same account is free. There is no charge per bus or per rule, so an idle stage costs nothing. The only fixed cost per stage is an optional interface endpoint.
- **Tests without AWS**: nothing official emulates EventBridge locally. Put publishing behind an injected `publish` port, and have the subscriber's logic be a plain function over the event plus the App's data layer. `npm test` then wires a fake bus that calls those functions directly, against local Postgres.

## 1. Publishing and subscribing with SST v4

### What `sst.aws.Bus` creates

Source: `.sst/platform/src/components/aws/bus.ts`, `bus-lambda-subscriber.ts` and `bus-base-subscriber.ts` (4.17.2). Upstream: <https://github.com/anomalyco/sst/blob/dev/platform/src/components/aws/bus.ts>.

- `new sst.aws.Bus(name, { logging?, transform? })` creates one `aws.cloudwatch.EventBus`. That is a **Custom Event Bus - Classic**, which routes through rules and targets.
- `bus.subscribe(name, subscriber, { pattern?, enabled?, transform? })` creates a `BusLambdaSubscriber`, made of:
  - an `EventRule`. Its pattern is built from `pattern.source`, `pattern.detailType` and `pattern.detail`. Without a pattern, it matches everything (`{ source: [{ prefix: "" }] }`).
  - a Lambda, through `functionBuilder`. `subscriber` can be a handler string, `FunctionArgs` (so `vpc`, `link`, `timeout`, `retries` and `environment` all apply), an existing `sst.aws.Function`, or an ARN.
  - a `lambda.Permission` for `events.amazonaws.com`, scoped to the rule's ARN.
  - an `EventTarget`. SST sets **no `retryPolicy` and no `deadLetterConfig`**, so EventBridge's defaults apply. Set them through `transform.target`.
- `bus.subscribeQueue(name, queue, args)` targets an SQS queue instead.
- `Bus.subscribe(name, busArn, ...)` and `Bus.get(name, busName)` subscribe to, or reference, a bus that lives elsewhere.
- **Linking** (`getSSTLink`): exposes `{ name, arn }` and grants `events:*` on the bus's ARN.

### Publishing from an App's server

Two options:

1. **The AWS SDK**: `@aws-sdk/client-eventbridge` with `PutEventsCommand`, `EventBusName: Resource.Bus.name`. This is the example in SST's own docs comment.
2. **SST's helper**: `bus.publish(Resource.Bus, def, properties)` from `sst/aws/bus`, with `bus.subscriber(defs, cb)` and `event.builder({ validator })` from `sst/event` for typed events. Source: `node_modules/sst/dist/aws/bus.js`. It signs with `aws4fetch` and sets `Source` to `"<app>.<stage>"`, `DetailType` to the event type, and `Detail` to `{ metadata, properties }`.

   **Caveat, from the source**: `bus.publish` throws only when `!res.ok`. It never reads `FailedEntryCount`. PutEvents returns HTTP 200 even when an entry fails ("A response `Entries` array can include both successful and unsuccessful entries. You must detect unsuccessful entries", [eb-putevents](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-putevents.html#eb-failure-handling)). So a failed entry from `bus.publish` would pass silently. Whichever way we publish, our own wrapper must check `FailedEntryCount` and `Entries[i].ErrorCode`.

Also from the same page: "If you use `PutEvents` to publish an event to an event bus that does not exist, ... EventBridge will send a `200` response, it will not fail the request". A wrong bus name therefore fails silently.

### Where subscribers live in this repo

The subscriber is an ordinary `sst.aws.Function`. A subscriber that writes an App's Copy would be declared in that App's `infra/<app>.ts` and look like `<App>Migrator`:

```ts
bus.subscribe("WorkerAccountCopy", {
  handler: "packages/worker/events/subscriber.handler",
  vpc: network, // undefined under sst dev
  link: [database], // WorkerDatabase
  environment: rdsCertificates,
  timeout: "30 seconds", // a paused cluster takes ~15 s to resume
}, { pattern: { detailType: ["account.renamed", ...] } });
```

This is a sketch, not checked by a deploy. It would need a role that writes, where today `<app>_app` only reads. The roles are for the later tickets to decide.

## 2. How `sst dev` runs a Bus and its subscribers

Sources: [sst.dev/docs/live](https://sst.dev/docs/live/), `FunctionArgs.dev` in `function.ts`, `.sst/platform/functions/bridge/bridge.go`, and upstream `pkg/project/env.go` and `cmd/sst/shell.go`.

- **The bus and the rules are real AWS resources**, in the personal stage, even under `sst dev`. Only Lambda functions are replaced: "it deploys your app and replaces the Lambda functions with a stub version" (Live docs). In `sst dev` a stub version of your function is deployed (`FunctionArgs.dev`, default `true`).
- **Subscribers run on the developer's machine.** EventBridge invokes the stub in AWS. The stub forwards the invocation over AppSync Events to the local `sst dev`, which runs the handler locally as a Node worker. Under `sst dev`, `network` is `undefined` and `<App>Database` points at the local container (`infra/database.ts`). A live subscriber therefore **reaches the local Docker Postgres**. Live docs: "By default your local functions cannot connect to resources in a VPC", which doesn't matter here because nothing local is in one.
- **Credentials**: a live function runs with "the right IAM permissions" (Live docs). An `sst.aws.React` dev server gets credentials by assuming its server function's role. `ssr-site.ts` registers `_dev: { aws: { role: server.nodes.role.arn } }`, and `env.go` calls `sts:AssumeRole` and sets `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` and `AWS_REGION`. A linked Bus is part of that role, so **a local App under `sst dev` can publish to the personal stage's real bus**.
- **So under `npm run dev`, Events flow between Apps through real EventBridge in the personal stage**: a local App publishes, AWS routes the event, and a local subscriber writes to local Postgres. This needs AWS credentials and network access. Expect a little latency: an AWS round trip plus the AppSync hop.
- **Isolation** (`sst shell --target <App> -- react-router dev`): `shell.go` with `--target` also calls `EnvFor`, so the Isolated App gets the same assumed-role credentials and links. **Its publishes go to the personal stage's real bus.** What happens next depends on whether `sst dev` is running for that stage:
  - **If `sst dev` is running**, the local subscribers receive the event and apply it.
  - **If it isn't**, the stub waits 16 s for a local worker. It then posts a _successful_ response with the body `{"statusCode":"500","body":"sst dev is not running ..."}`. It doesn't post an error (`bridge.go`, the `time.After(timeout)` branch). Lambda counts the invocation as a success, so **neither Lambda nor EventBridge retries it, and the event is lost**. The Live docs only say requests "timeout". The success-not-error detail comes from the bridge source. This matches #89's "An Isolated App's Events need not reach anyone", but it costs about 16 s of stub Lambda time per subscriber per event.
- **AppSync Events cost** for Live: "roughly $1.00 per million messages and $0.08 per million connection minutes", and nothing while idle (Live docs).
- **`sst deploy` to a personal stage** replaces the stubs with the real functions (Live docs).

## 3. Delivery guarantees to a Lambda target

| Property                                             | Classic bus → Lambda                                                                                                                                                                                                                                                                                                                            | Source                                                                                                                                                                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Delivery                                             | At-least-once: "EventBridge provides at-least-once event delivery to targets, including retry with exponential backoff for up to 24 hours."                                                                                                                                                                                                     | [EventBridge features](https://aws.amazon.com/eventbridge/features/)                                                                                                                                     |
| Invocation                                           | Lambda is invoked **asynchronously** ("Lambda function (ASYNC)")                                                                                                                                                                                                                                                                                | [eb-targets](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-targets.html)                                                                                                                   |
| Ordering                                             | **None** on the Classic bus. Ordering is a feature of the new Custom Event Bus's FIFO subscribers (see below). Even there, "order then holds only up to the hand-off into Lambda's asynchronous queue" with `InvocationType` `EVENT`.                                                                                                           | [eb-custom-bus-ordering](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-ordering.html)                                                                                           |
| EventBridge retries (hand-off to Lambda)             | Default "24 hours and up to 185 times with an exponential back off and jitter". Configurable per target (`RetryPolicy.MaximumRetryAttempts`, `MaximumEventAgeInSeconds`). After that "the event is dropped".                                                                                                                                    | [eb-rule-retry-policy](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-retry-policy.html)                                                                                               |
| Target DLQ                                           | A standard SQS queue only (not FIFO), in the same Region, with a resource policy that lets `events.amazonaws.com` call `sqs:SendMessage`. Non-retriable errors (missing permission, target gone) go straight to the DLQ. Metrics: `InvocationsSentToDLQ` and `InvocationsFailedToBeSentToDLQ`. In SST: `transform.target` → `deadLetterConfig`. | [eb-rule-dlq](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-rule-dlq.html)                                                                                                                 |
| Lambda retries (function errors, including timeouts) | Default **2 retries**, 1 min then 2 min apart. Throttles and 5xx are retried for up to the max event age. In SST: `retries` (0–2) on the subscriber function creates a `FunctionEventInvokeConfig`.                                                                                                                                             | [Lambda async error handling](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html), `function.ts`                                                                          |
| Lambda max event age                                 | Default **6 h**, valid range **60–21,600 s**                                                                                                                                                                                                                                                                                                    | [PutFunctionEventInvokeConfig](https://docs.aws.amazon.com/lambda/latest/api/API_PutFunctionEventInvokeConfig.html)                                                                                      |
| Lambda failure capture                               | A function DLQ (SQS or SNS), or an on-failure destination (SQS, SNS, Lambda, S3 or an EventBridge bus). In SST: `transform.eventInvokeConfig` or `transform.function`.                                                                                                                                                                          | same                                                                                                                                                                                                     |
| Duplicates inside Lambda                             | "it's possible for it to receive the same event from Lambda multiple times because the queue itself is eventually consistent"                                                                                                                                                                                                                   | [Lambda async error handling](https://docs.aws.amazon.com/lambda/latest/dg/invocation-async-error-handling.html)                                                                                         |
| Lambda's own drops                                   | "If the function can't keep up with incoming events, events might also be deleted from the queue without being sent to the function."                                                                                                                                                                                                           | same                                                                                                                                                                                                     |
| Event size                                           | A PutEvents request carries up to 10 entries, and their total must be under **1 MB** (1,048,576 bytes). A single entry may use the whole 1 MB.                                                                                                                                                                                                  | [PutEvents](https://docs.aws.amazon.com/eventbridge/latest/APIReference/API_PutEvents.html), [eb-putevents](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-putevents.html#eb-putevent-size) |
| Throughput (eu-west-2)                               | PutEvents 1,200 TPS, invocations 2,250 TPS (adjustable). 5 targets per rule, 300 rules per bus, **100 Classic buses per account per Region**.                                                                                                                                                                                                   | [eb-quota](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-quota.html)                                                                                                                       |

What this means for a Copy:

- There are **two retry layers**. EventBridge retries getting the event into Lambda's async queue. After that, Lambda's own retries (2) and max event age (6 h) govern. A paused Aurora cluster that times out the subscriber counts as a function error, and Lambda retries it. Set the subscriber's `timeout` above the ~15 s resume time.
- To make sure a committed write reaches every Copy eventually, which #89 requires, capture failures at **both** layers: a target DLQ, plus an on-failure destination or DLQ on the function. Alarm on both.
- **The handler must be idempotent and must tolerate reordering.** For example, apply a change only if its version or `updated_at` is newer than the Copy's. Two quick edits can arrive in the wrong order.
- **Publishing after the commit is a separate step**, and #89 says "a write that fails never announces". If the commit succeeds and the publish then fails (the NAT is down, PutEvents throttles, or an entry fails), nothing retries it unless we build that, for example with an outbox. This is a gap for the publish-path ticket. EventBridge does not close it.

### The new "Custom Event Bus" (not used by SST 4.17.2)

AWS now offers two products: **Custom Event Bus - Classic** (rules and targets) and a newer **Custom Event Bus** (subscribers, retention, FIFO subscribers with event groups, and 5-minute publish-time deduplication: "Together, this gives exactly-once ingestion", [eb-custom-bus-ordering](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-custom-bus-ordering.html)). The new bus has its own quotas (5 buses per account by default) and its own VPC endpoint (`eventsv2`). Its default subscriber `RetryPolicy` is 5 attempts and 300 s ([eb-quota](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-quota.html)). Its pricing is by data volume, not per event ([pricing](https://aws.amazon.com/eventbridge/pricing/)).

**`sst.aws.Bus` creates a Classic bus.** The Pulumi AWS provider bundled with SST 4.17.2 (`@pulumi/aws` 7.20.0) has no resource for the new bus or its subscribers. Using it would mean raw CloudFormation or a later provider. **Not confirmed**: whether any later SST or Pulumi release supports it, and whether Live works with its subscribers.

## 4. Reaching EventBridge from the VPC

From `infra/vpc.ts`:

- The private subnets' only route out is `0.0.0.0/0` through a **fck-nat `t4g.nano`**, single-AZ in `eu-west-2a`. Only DynamoDB has a gateway endpoint, and the stage security group allows all egress.
- **Publishing** from an App's server (VPC-bound on deployed stages) to the public `events.eu-west-2.amazonaws.com` therefore **works today through the NAT**, with no infra change. This is the same path Auth0 takes.
- **Receiving needs no route at all.** EventBridge invokes the subscriber through the Lambda service. The function's VPC config only governs the function's own outbound traffic, which here means Postgres inside the VPC. A subscriber that only writes its Copy needs neither the NAT nor an endpoint. This follows from how Lambda VPC networking works. I found no single AWS sentence that says it about EventBridge targets specifically.
- **Optional interface endpoint**: service `com.amazonaws.eu-west-2.events`. It serves the Classic bus (the new bus is `eventsv2`), and it "provides ... connectivity to EventBridge without requiring an internet gateway, network address translation (NAT) instance" ([eb-related-service-vpc](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-related-service-vpc.html)). With private DNS on, the SDK's default endpoint resolves to it with no code change. Its security group must allow 443 from the stage security group, which doesn't today. Reason to add it: the NAT is single-AZ and "acceptable off production", so while it's down, every publish fails, and with it the "committed write always reaches every Copy" promise. That makes this a production decision for the "Infra for production" ticket.
- **Endpoint cost** (PrivateLink, [pricing](https://aws.amazon.com/privatelink/pricing/)): billed per hour per AZ, plus $0.01/GB processed. The page shows no London hourly rate. Its only figure is "$0.01 per hour for each endpoint ENI". With two AZs that comes to roughly **$15/month per stage**. **The London rate is not confirmed**: check the pricing calculator.

## 5. Cost

Source: [aws.amazon.com/eventbridge/pricing](https://aws.amazon.com/eventbridge/pricing/). The page shows no London-specific rates, so these figures are its US examples. **The eu-west-2 rates are not confirmed.**

- **Classic bus**: **$1.00 per million custom events** published, with each 64 KB chunk counted as one event. Delivery to targets in the same account costs $0.00. Cross-account delivery costs $1.00/M, which we don't need.
- **Nothing is charged per bus, per rule or per stage**: "All event buses carry no minimum charge." So qa, production and every personal stage cost nothing while idle.
- **Lambda**: subscriber invocations are ordinary Lambda requests plus duration. They're negligible at this scale.
- **Per stage, optionally**: the interface endpoint, about $15/month (§4). The SQS DLQs cost almost nothing while empty.
- **Personal stages under `sst dev`**: AppSync Events at about $1/M messages. Each event published while `sst dev` is off also costs about 16 s of stub Lambda time per subscriber.
- **Quota to watch**: 100 Classic buses per account per Region. Each stage, personal ones included, creates one bus. Isolation needs a personal stage too.

## 6. Testing without AWS

AWS publishes no local EventBridge emulator. Third-party emulators exist (LocalStack), but those aren't primary sources, and #89 asks that `npm test` need no AWS. Our options:

- **Hide publishing behind a port.** Write it as the App's own `publish(event)` function, injected the same way loaders get `workerDataContext`. The real one wraps PutEvents, checks `FailedEntryCount`, and reads `Resource.Bus.name`. Tests inject a fake that records events, or that hands them straight to the receiving App's apply function. This matters because the SDK helper `bus.publish` needs credentials and `Resource.App` at call time (`node_modules/sst/dist/aws/bus.js`, `aws/client.js`). It throws "No AWS credentials found" without them.
- **Keep the subscriber thin.** The Lambda handler should only parse the EventBridge envelope (`detail-type`, `detail`) and call a plain `applyX(event, data)` function. Test `applyX` against the local Docker Postgres, as `npm test` already does. Build envelope fixtures from the event shape in [eb-events](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-events.html). `aws-lambda`'s `EventBridgeEvent` type is already what SST's `bus.subscriber` uses.
- **Test idempotency and order explicitly**: deliver the same event twice, and deliver two events in reverse order. Both happen in production (§3).
- **Mocking the SDK client** (for example `aws-sdk-client-mock`) is possible for the real publisher's `FailedEntryCount` handling. It's third-party: not checked here.
- **`npm run e2e` with a real Event** needs `sst dev` against the personal stage, since the bus is real AWS (§2). A run without AWS can only use the fake bus.

## Not confirmed from a primary source

- eu-west-2 prices for EventBridge Classic events and for interface endpoints. The pricing pages show US examples only.
- That a VPC-bound Lambda receives EventBridge invocations without any route out. This follows from how Lambda VPC networking works, but I found no AWS page that says it about EventBridge targets specifically.
- Support for the new Custom Event Bus in any SST or Pulumi release after 4.17.2 / `@pulumi/aws` 7.20.0, and whether Live works with it.
- The Live docs only say requests "timeout" when `sst dev` is off. The "successful response, so no retry" behaviour comes from reading `bridge.go` (4.17.2), not from a doc, and wasn't tested.
