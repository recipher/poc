# A Copy is refilled by an announced Event that a hand-run script publishes

A **Copy** fills only from **Events** announced after its subscriber exists ([0014](./0014-apps-share-data-by-events-into-copies.md)), so Entities, arriving after every **Account**, would never see the ones that don't change again. So Account publishes a fifth detail-type, `Account announced`, carrying the whole record at its current `version` like the other four. `npm run announce` in Account reads every Account, **Archived** ones included, and announces each. A person runs it on a deployed stage through Session Manager, as Holidays' purge is run ([0030](./0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md)), or under `sst shell` locally, following the runbook in Account's README. Every App that keeps a Copy of Accounts (Entities, Worker, Home) applies it with `applyToCopy`, so it changes nothing a Copy already holds and is safe to run again; every other receiver ignores it.

On each stage the order is: the platform deploys Account's side, Entities deploys and creates its rule ([0043](./0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)), then someone runs `npm run announce`.

## Considered Options

- **A migration that re-announces every Account as `Account changed`**: no hand step, but Access would look up, and might recreate, every **Owner** in Auth0 ([0017](./0017-access-makes-owners-users-from-events.md)), and the migration can run before Entities' rule exists.
- **A hand-run script that publishes `Account changed`**: the same Auth0 churn, by hand.
- **EventBridge archive and replay**: an archive holds only what arrives after it's created.

## Consequences

- A Copy left stale by an Event in a failure queue can now be repaired by running the script, which 0014 had no way to do.
- Accounts were at first the only records that could be announced again, a Worker or Legal Entity equivalent waiting until a Copy needed it. Since then Entities' `npm run announce` announces Legal Entities and Pay groups, and Worker's announces Workers with `Worker announced`, so Entities' Copy of Workers can be filled ([0064](./0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)): Entities, Account, Home and Time apply it with `applyToCopy`, and every other receiver ignores it.
