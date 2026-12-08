# An External App announces on the platform's Bus, with shapes from `@poc/events`

An **External App** tells the platform something by putting an **Event** on the platform's Bus, and the platform decides what follows. Holidays is the first: when a **Sync** finishes, its Sync Lambda announces `Sync finished` (source `poc.holidays`), and `InboxSubscriber` turns it into a **Notification** to the **Administrator** who started it ([0019](./0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)). The External App says what happened; who is told, and in what words, stays in the Inbox's code, and only `InboxSubscriber` calls Novu ([0020](./0020-notifications-go-through-novu-cloud-in-the-eu.md)).

- **The platform publishes its Bus.** On every stage with a Bus, personal stages included, it writes the Bus's name and ARN under `/poc/<stage>/platform/bus/…`. `platformBus()`, beside `platformLinks()` and `platformNetwork()` in `@poc/auth/platform-links`, reads them, so the name is never guessed (PutEvents to a missing bus answers 200 and drops the Events). The External App grants `events:PutEvents` on that ARN only to what announces: for Holidays, the Sync Lambda.
- **The shapes live in `@poc/events`.** Its source, `detail-type`s and zod schemas sit beside Worker's and Account's, and the External App vendors `@poc/events` for them and `eventBridgePublisher`. `Sync finished`'s `detail` is `{ id, by, year, outcome, counts, countries, reason? }`: `outcome` is `finished`, `finished-with-failures` or `failed`, `counts` the Holidays added, updated, dropped and kept (left alone as changed by hand), `countries` those done, failed and in all, and `reason` why a failed one stopped. `id` is the Sync's own ULID.
- **Events join the Shell–App contract.** `@poc/frame`'s contract list gains the Events an External App publishes and the Bus's SSM names ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). An Event's shape changes only by adding fields, and a change that can't is a new `detail-type`, so an Event never moves the Contract floor.
- **The review rule widens.** [0025](./0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)'s check adds: it puts Events on the Bus only through `platformBus()`, and only from what announces them.

**No outbox yet.** Holidays has none in v1 ([0026](./0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)), so the Sync Lambda publishes once, after committing its `syncs` row's outcome, and only logs a failure (its retries are off). A lost `Sync finished` costs a Notification; the Sync page still shows the outcome. When Holidays sends Holidays to Account, the outbox it gains carries this Event too.

## Considered Options

- **A generic "notify these Users" Event**, `{ to, subject, body, app, path }`, which `InboxSubscriber` forwards: no platform change per kind of Notification, but any App on the Bus could send any User any words, and the wording would leave the Inbox.
- **Holidays calling Novu itself**: breaks 0020's seams, and the Novu secret, crossing SST apps through SSM, would sit in plain text in Holidays' Pulumi state.
- **Copying the shapes into Holidays**: no vendored `@poc/events`, but two copies of a contract shape that nothing checks against each other.

## Consequences

- Holidays gets a folder in the Inbox (`notifies: true`), and the Inbox shows only the folders of Apps the User can see, so only Administrators see it.
- `holidays-sync-finished` is the second of the Novu Free plan's 5 workflows.
