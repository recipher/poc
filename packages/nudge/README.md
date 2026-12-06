# @poc/nudge

Nudges: what an App tells its open pages when a Worker or Account changes, so a page showing that kind of record fetches its data again without a reload ([ADR 0016](../../docs/adr/0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)). A Nudge is `{ kind, id }` and carries no record data: loaders stay the only way data reaches a page. Each App has one topic, `poc/<stage>/<app>`, on the stage's `Realtime` (AWS IoT Core over WebSockets). Servers publish, and browsers only subscribe.

## Exports

- **`@poc/nudge`**, shapes only, safe anywhere:
  - `nudge`, the zod schema, and `Nudge`: `{ kind: "worker" | "account", id }`. `nudgeKinds` and `NudgeKind`.
  - `nudgingApps` (`worker`, `account`, `home`), `NudgingApp` and `isNudgingApp`.
  - `topicFor(prefix, app)`: an App's topic under the stage's prefix (`poc/<stage>`).
  - `NudgeGrant`: what the token route gives a page, `{ token, url, topic }`.
- **`@poc/nudge/server`**:
  - `Nudger`, the port: `nudge(app, nudge)`, which may throw. `bestEffort(nudger)` logs and swallows a failed publish, for callers that mustn't fail on one.
  - `realtimeNudger(links?)`, the adapter: IoT's data-plane publish on the App's topic, one attempt with short timeouts. It reads the links on each Nudge and does nothing without them. `memoryNudger({ throws? })`, the fake for tests, records what it's given in `nudged`.
  - `nudgeLinks()`: the `Realtime` and `Nudges` links, or `undefined` without both. Reading a missing link from `Resource` throws, so it checks first.
  - `mintToken({ app, secret })` and `verifyToken(token, { secret })`: an HMAC-signed `{ app, exp }`, valid for `tokenLifetime` (15 minutes).
  - `authorise(token, { secret, prefix })` and `authorizerHandler(link)`, the `Realtime` authoriser on SST's helper. It grants subscribe on the token's App topic alone and nothing to publish. It throws on an expired, forged or other-App token, so IoT refuses the connection, since returning no grants would still let it connect. It keeps the connection for an hour (`disconnectAfterInSeconds: 3600`), and sets `refreshAfterInSeconds` past that: a refresh re-runs the authoriser on the same, long-expired token.
  - `forwardedNudge(envelope)` and `forwarderHandler(nudger)`, the forwarder on the Bus: each owner's Event (`poc.account`, `poc.worker`) as a Nudge on the owner's topic. A failed publish is logged and swallowed, so EventBridge doesn't retry it.
- **`@poc/nudge/client`**, the framework-neutral browser core (ADR 0009):
  - `createNudgeClient({ fetchGrant, connect, revalidate, onStatus?, visibility?, renderedAt? })`. Listeners (`listen({ kinds, id? })`) say which kinds of record they show and, on a detail page, which one record. The first listener connects, and a page has one connection however many listen. A Nudge some listener shows (its kind, and its id if the listener names one) asks for a revalidation. `onStatus` reports `connecting`, `connected`, `refused` or `closed`. Over the page's life:
    - **Bursts coalesce**: at most one `revalidate` runs and one waits, so a reseed's dozens of Nudges cost a page two.
    - **A hidden tab waits**: while `visibility.hidden`, a revalidation is deferred, and runs once when the tab is shown. `visibility` defaults to `document`'s (`documentVisibility()`).
    - **The first connect** revalidates only if it's more than `firstConnectGrace` (2 s) after `renderedAt`, which defaults to the navigation's start (`performance.timeOrigin`). Nothing replays a Nudge sent before the page subscribed.
    - **Reconnects**: when the connection closes (the network drops, or IoT ends it at the hour), the client waits `reconnectDelay` (1 s, doubling while connections keep failing, up to `maxReconnectDelay`), fetches a fresh token and connects again. Each reconnect revalidates once, for the Nudges missed meanwhile. A token that can't be fetched (offline) is retried; a refused one, as after sign-out, stops the client at `refused`.
  - `fetchGrant(path?)`: fetches `/nudges/token`, without following redirects. Signed out, the auth middleware answers a fetch with a redirect to itself, so anything but a 2xx counts as refused.
  - `mqttConnect`: MQTT 3.1.1 over WebSockets, the token as the password, as SST's browser example connects. `mqtt` loads on first use, in the browser only. mqtt.js doesn't reconnect by itself, since a reconnect needs a fresh token: it reports the close (IoT refuses a bad token by closing the socket), and the client core reconnects.
- **`@poc/nudge/react-router`**: `useNudges({ kinds, id? })`, wired to `useRevalidator`. It puts the connection's status on `<html data-nudges>`, which e2e waits on.
- **`@poc/nudge/react-router.server`**: `nudgeTokenLoader(app, links?)`, an App's token route's loader. Without the links it answers 404.
- **`handlers/`**: the Lambdas `infra/realtime.ts` points at, `authorizer.ts` and `forwarder.ts`.

## Making a page live

1. Give the App a token route, beside its other routes, not under `/auth/` (which the auth middleware lets through signed out):

   ```ts
   // app/routes.ts
   route("nudges/token", "routes/nudge-token.ts"),
   // app/routes/nudge-token.ts
   export const loader = nudgeTokenLoader("account");
   ```

   The root's auth middleware runs for resource routes too, so only a live Session (no recorded sign-out, Impersonation included) reaches the loader.

2. Link `Realtime` and `Nudges` to the App's server in `infra/`.
3. Call `useNudges({ kinds: ["account"] })` in the page. A list hears any Nudge of its kinds. A detail page names its record, `useNudges({ kinds: ["account"], id: account.id })`, and passes by Nudges for others. `revalidate()` reruns every active loader, so a list in a layout revalidates the page open beside it too.

## Who nudges

- **Owners' pages** (Worker's Workers, Account's Accounts): `NudgeForwarder`, a Lambda on the Bus filtered on `poc.worker` and `poc.account`, publishes each Event as a Nudge on the owner's topic. An Event goes out only after its write commits, so the page refetches committed data. Writes don't publish Nudges themselves, so their latency is unchanged.
- **Receivers' pages** (Worker's Copy of Accounts, Home's Copies of Workers and Accounts): the App's `<App>Subscriber` nudges its own topic once `applyToCopy` has changed a row, so a page never refetches before its Copy has the change, and a duplicate or stale Event nudges nobody (see `@poc/events`' README). Home's dashboard hears `worker` and `account`; the Workers list hears `account` too, and a Worker's page its own Account's.
- The authoriser and the forwarder are `dev: false`: they run in AWS even on a personal stage under `sst dev`, so changing them means redeploying it.

## Infra

`infra/realtime.ts` declares:

- `Nudges`, an `sst.Linkable` holding the generated per-stage secret (a `random.RandomPassword`, never committed) and the topic prefix, `poc/<stage>`. IoT has one endpoint per account and Region, shared by every stage, so the prefix keeps stages apart.
- `Realtime`, with its authoriser linked to `Nudges`. Linking `Realtime` gives a server the endpoint and authoriser name, and `iot:Publish`.
- `NudgeForwarder`, with no VPC and no retries.

## Tests

The unit tests cover the token and the authoriser's grants, the token route behind the real auth middleware, the forwarder's mapping and its swallowed failure, and the client core on a fake connection, fake timers and a fake visibility (coalescing, hidden tabs, reconnects, the first-connect rule and a refused token). `realtimeNudger` and `mqttConnect` stay thin and are exercised by e2e (`packages/e2e`, `nudges.spec.ts`), against the stub's broker.
