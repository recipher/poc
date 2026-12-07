# Local dev and e2e run Novu in Docker

Under `npm run dev` everything else is your personal stage's real AWS, but **Notifications go to a Novu running in Docker on your machine**, not to Novu Cloud's Dev environment ([0020](./0020-notifications-go-through-novu-cloud-in-the-eu.md)). A Notification is addressed by the Owner's email ([0021](./0021-novu-knows-a-user-by-their-lowercased-email.md)), and every personal stage shares the Auth0 dev tenant and, from the same seed, the same Owners' emails. In one shared Novu environment each developer's Changes would reach every other developer's bell. Novu Cloud's two environments are left to `qa` and production.

**The e2e suite uses the same local Novu, for real**, in an organisation of its own. Novu publishes no mock, and a stub of ours would have to copy its Inbox API and socket.io protocol: the very surface e2e is there to check. Docker is already required for Postgres. `npm test` needs no Novu: it fakes Novu's API in-process, as Access's tests fake Auth0.

## Considered Options

- **Novu Cloud's Dev environment for every personal stage**: nothing to run locally, but developers would notify each other's Users, and every laptop would spend the Free plan's 10,000 runs a month.
- **A stub of Novu in the e2e stub server**, as it fakes Realtime ([0016](./0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)): no extra containers, but a reimplementation of Novu's Inbox API and live events that would drift from the real thing.

## Consequences

- `npm run dev` needs about 1.2 GB of Novu images, and MongoDB, Redis and Novu's api, worker and ws running beside Postgres. The container keeps running after `sst dev` exits.
- A fresh Novu volume is empty and has new keys, so `npm run dev` sets it up (organisations, HMAC, `record-changed`) and writes its keys to a gitignored file _before_ `sst dev` starts, since infra reads them then.
- Novu's container names are fixed, so dev and e2e share one instance, kept apart by organisation. e2e's is kept between runs, because its servers start before its setup; each run starts clean by deleting the e2e Users' subscribers.
- Locally `@novu/js` talks socket.io, not Novu Cloud's PartySocket. The events are the same, but the transport is checked only on deployed stages.
