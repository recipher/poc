# An External App hears the platform's Bus by a rule in its own SST app

Entities keeps a **Copy** of each **Account**, so an **External App** now receives the platform's **Events** as well as announcing them ([0028](./0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)). Its own SST app subscribes with `sst.aws.Bus.subscribe(name, busArn, …)` for a Bus it didn't create, which puts a rule on the platform's Bus in the External App's own state. It works because External Apps deploy into the platform's AWS account, so no bus resource policy is needed and the subscriber Lambda needs no IAM on the Bus. The External App owns its subscriber and failure queue as a Platform App does ([0014](./0014-apps-share-data-by-events-into-copies.md)): one `<App>Subscriber` filtered on `source`, retrying into `<App>FailedEvents`, copied from `declareBusSubscriber`.

- **The ARN comes from a helper that grants nothing.** A new function in `@poc/auth/platform-links` returns the Bus's ARN from `/poc/<stage>/platform/bus/arn`, without `platformBus()`'s `events:PutEvents` grant, so subscribing never confers the right to announce.
- **The contract grows.** `@poc/frame`'s contract list gains the helper and "Events an External App receives": for Entities, `poc.account`'s detail-types. They change only by expanding, as every Event does (0014), so they never move the Contract floor ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)).
- **A Platform App hears an External App** the ordinary way: the External App's source and shapes join `@poc/events`, the Platform App's subscriber takes that source in `infra/`, and `subscriberHandler` admits it. Account hears `poc.entities` and keeps a Copy of each Account's Legal Entities.
- **Account must listen first.** On each stage the platform deploys its side before the External App first announces, because the outbox can't rescue an Event that no rule matched.

Worked out in [the research](https://github.com/recipher/poc/blob/research/external-app-events-both-ways/docs/research/external-app-events-both-ways.md).

## Considered Options

- **The platform owns the rule**, targeting the External App's Lambda: teardown stays in the platform's hands, but the platform would have to know each External App's internals and redeploy for every change to them.

## Consequences

- A stage's platform Bus can't be removed while an External App's rule is still on it: remove the External App's stage first, the same order its use of the platform's subnets already imposes ([0026](./0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)).
- An Isolated External App hears no Events, so its Copies hold only what its own seed puts there.
