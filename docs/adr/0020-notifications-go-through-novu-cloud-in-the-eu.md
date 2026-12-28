# Notifications go through Novu Cloud in the EU

**Notifications** are made, stored and delivered by a third-party service, so the product doesn't build its own feed, realtime and read state. **We use Novu Cloud, in its EU region, for every deployed stage.** We're on its Team plan. It was the one vendor that met every must-have on its Free plan, where we began: a headless client for our own UI, realtime counts, a per-User browser credential that our code hands over (so no third-party cookies in an iframe), filtering by source **App** and read/unread on the server, archive, EU data residency, and a self-hostable MIT core for local dev and e2e ([0022](./0022-local-dev-and-e2e-run-novu-in-docker.md)). ([Research](https://github.com/recipher/poc/blob/research/notification-vendors/docs/research/notification-vendors.md).)

**One Novu workflow per kind of Notification**, starting with `record-changed` for every **Change** to a **Worker** or **Account**. The source App, the record's Location and the changed fields ride in the trigger's `data`, and the Inbox filters on `data.app`. A new App adds nothing in Novu; a new kind of Notification adds a workflow.

**Novu stays behind two seams.** On the server, only `InboxSubscriber` calls it ([0019](./0019-inbox-makes-notifications-from-events-that-carry-their-before-state.md)); the only other use of its secret is hashing a User's subscriber id for the browser, with `@poc/notifications`' `subscriberHash`, which only the Shell (for the bell in its header) and the Inbox run. In the browser, `@poc/notifications` wraps `@novu/*`, and only the Shell and the Inbox import it: no App imports Novu directly. Changing vendor touches those two places.

**`transactionId` is the Event's `id` plus the recipient**, so a trigger the Bus delivers twice is ignored. Novu's `Idempotency-Key` header is not enabled for every organisation, so we don't rely on it.

## Considered Options

- **Knock**: the richest server-side filters, counts that follow them, and an expiring signed token. But $250/month as soon as we leave the free tier, EU only on request, and no self-host.
- **Courier**: filters the App by tag only, and EU hosting needs a paid plan.
- **SuprSend**: unclear whether its filters run on the server, and whether EU is open below Enterprise.
- **MagicBell**: no EU region, no local story, and a 1,000-delivery free tier.
- **Self-hosting Novu on AWS**: no vendor dependency, but MongoDB, Redis and several services to run in our VPC for a proof of concept.
- **Building it ourselves**: a table, realtime over our Nudges, our own read state. The whole of what the vendor sells.

## Consequences

- The browser credential is an HMAC of the subscriber id that never expires: a leaked one reads and changes one User's Notifications until the environment's secret key is rotated. The Inbox session it opens lasts 15 days. Novu's signed login tokens (at most an hour, an environment can require them) replace it once Novu turns them on for our organisation: in December 2026 they answered `subscriber_tokens_disabled`.
- HMAC must be on in every Novu environment we use, Production included. Without it Novu doesn't check the hash. Novu's API can switch it on but doesn't report it, so every deploy of a stage with Novu switches it on again, and `novu:dev` does locally.
- An **App** shows Notifications in the **Shell**'s frame only while it is same-site with the **Shell**, as every package is under `testglobal.net` and `poc.localhost` ([0004](./0004-each-package-signs-in-as-its-own-auth0-client.md)). `@novu/js` reads `localStorage` while opening its session, and in a cross-site frame Chromium and Firefox block it along with third-party cookies, so the session never opens. WebKit partitions it instead. An **Isolated App** is top-level, so it's unaffected. ([Spike](https://github.com/recipher/poc/tree/spike/novu-in-iframe/spikes/novu-in-iframe), [findings](https://github.com/recipher/poc/issues/197).)
- Notifications last 90 days on the Team plan (30 on Free), and the Inbox says so. **History** stays the permanent record of every Change.
- The Team plan ([Novu's pricing](https://novu.co/pricing/), December 2026) allows 100 workflows, or more on request, 250,000 runs a month (then $1.20 a thousand), 600 triggers a second (then 429 with `Retry-After`) and 10 environments. The deployed stages use two of them, Dev and Prod, between them. Personal stages and e2e use a local Novu instead ([0022](./0022-local-dev-and-e2e-run-novu-in-docker.md)).
