# @poc/nudge

Nudges: what an App tells its open pages when a Worker or Account changes, so a page showing that kind of record fetches its data again without a reload ([ADR 0016](../../docs/adr/0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)). A Nudge is `{ kind, id }` and carries no record data: loaders stay the only way data reaches a page. Each App has one topic, `poc/<stage>/<app>`, on the stage's `Realtime` (AWS IoT Core over WebSockets). Servers publish, and browsers only subscribe.

## Exports

- **`@poc/nudge`**, shapes only, safe anywhere:
  - `nudge`, the zod schema, and `Nudge`: `{ kind: "worker" | "account", id }`. `nudgeKinds` and `NudgeKind`.
  - `nudgingApps` (`worker`, `account`, `home`), `NudgingApp` and `isNudgingApp`.
  - `kindBySource`: the kind of record each owning App's Events are about, by their `source` (`@poc/events`' `accountSource` and `workerSource`). The owning App is the App of the same name. The forwarder and Home's `receive` share it.
  - `topicFor(prefix, app)`: an App's topic under the stage's prefix (`poc/<stage>`).
  - `NudgeGrant`: what the token route gives a page, `{ token, url, topic }`.
- **`@poc/nudge/server`**:
  - `Nudger`, the port: `nudge(app, nudge)`, which may throw. `bestEffort(nudger)` logs and swallows a failed publish, for callers that mustn't fail on one.
  - `realtimeNudger()`, the adapter: IoT's data-plane publish on the App's topic, one attempt with short timeouts. It reads the links on each Nudge and does nothing without them. `memoryNudger({ throws? })`, the fake for tests, records what it's given in `nudged`.
  - `nudgePublisherLinks()`: the `Realtime` and `Nudges` links a publisher reads, or `undefined` without both. `nudgeLinks()`: those and `NudgesSecret`, which an App's server reads to issue tokens, or `undefined` without all three. Reading a missing link from `Resource` throws, so each checks first.
  - `mintToken({ app, secret })` and `verifyToken(token, { secret })`: an HMAC-signed `{ app, exp }`, valid for `tokenLifetime` (15 minutes).
  - `authorise(token, { secret, prefix })` and `authorizerHandler(links)` (reading the `Nudges` and `NudgesSecret` links), the `Realtime` authoriser on SST's helper. It grants subscribe on the token's App topic alone and nothing to publish. It throws on an expired, forged or other-App token, so IoT refuses the connection, since returning no grants would still let it connect. It keeps the connection for an hour (`disconnectAfterInSeconds: 3600`), and sets `refreshAfterInSeconds` past that: a refresh re-runs the authoriser on the same, long-expired token.
  - `forwardedNudge(envelope)` and `forwarderHandler(nudger)`, the forwarder on the Bus: each owning App's Event (`poc.account`, `poc.worker`) as a Nudge on its topic. A failed publish is logged and swallowed, so EventBridge doesn't retry it.
- **`@poc/nudge/client`**, the framework-neutral browser core (ADR 0009):
  - `createNudgeClient({ fetchGrant, connect, revalidate, onStatus?, visibility? })`. Listeners (`listen({ kinds, id?, renderedAt? })`) say which kinds of record they show and, on a detail page, which one record. The first listener connects, and a page has one connection however many listen. Once the last listener goes, the client closes the connection and stops reconnecting, and the next listener connects again. A navigation that swaps one page's listeners for the next's in one go keeps the connection. A Nudge some listener shows (its kind, and its id if the listener names one) asks for a revalidation. `onStatus` reports `connecting`, `connected`, `refused` or `closed`. Over the page's life:
    - **Bursts coalesce**: at most one `revalidate` runs and one waits, so a reseed's dozens of Nudges cost a page two.
    - **A hidden tab waits**: while `visibility.hidden`, a revalidation is deferred, and runs once when the tab is shown. `visibility` defaults to `document`'s (`documentVisibility()`).
    - **The first connect** revalidates only if it's more than `firstConnectGrace` (2 s) after the earliest listener's `renderedAt`, when its page rendered its data. It defaults to when the listener started listening, as after a client-side navigation. Nothing replays a Nudge sent before the page subscribed.
    - **Reconnects**: when the connection closes (the network drops, or IoT ends it at the hour), the client waits `reconnectDelay` (1 s, doubling while connections keep failing, up to `maxReconnectDelay`), fetches a fresh token and connects again. Each reconnect revalidates once, for the Nudges missed meanwhile. A token that can't be fetched (offline, or a 5xx such as a cold start's 502) is retried with the same backoff; a refused one, as after sign-out, stops the client at `refused`.
  - `fetchGrant()`: fetches `/nudges/token`, without following redirects. Only what the auth middleware and the token route answer for no Session or no links counts as refused: a redirect (signed out, the middleware answers a fetch with a redirect to itself), 401, 403 or 404. Anything else that isn't a 2xx throws, so the client retries it.
  - `mqttConnect`: MQTT 3.1.1 over WebSockets, the token as the password, as SST's browser example connects. `mqtt` loads on first use, in the browser only. mqtt.js doesn't reconnect by itself, since a reconnect needs a fresh token: it reports the close (IoT refuses a bad token by closing the socket), and the client core reconnects.
- **`@poc/nudge/react-router`**: `useNudges({ kinds, id? })`, wired to `useRevalidator`. Its listener's `renderedAt` is the navigation's start for a page hydrating server-rendered HTML, and its first render for a page a client-side navigation rendered. It puts the connection's status on `<html data-nudges>`, which e2e waits on.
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

2. Link `nudgeLinks.server` (from `infra/realtime.ts`) to the App's server in `infra/`.
3. Call `useNudges({ kinds: ["account"] })` in the page. A list hears any Nudge of its kinds. A detail page names its record, `useNudges({ kinds: ["account"], id: account.id })`, and passes by Nudges for others. `revalidate()` reruns every active loader, so a list in a layout revalidates the page open beside it too.

## Who nudges

- **Owning Apps' pages** (Worker's Workers, Account's Accounts): `NudgeForwarder`, a Lambda on the Bus filtered on `poc.worker` and `poc.account`, publishes each Event as a Nudge on the owning App's topic. An Event goes out only after its write commits, so the page refetches committed data. Writes don't publish Nudges themselves, so their latency is unchanged.
- **Receivers' pages** (Worker's Copy of Accounts, Account's Copy of Workers, Home's Copies of Workers and Accounts): the App's `<App>Subscriber` nudges its own topic once `applyToCopy` has changed a row, so a page never refetches before its Copy has the change, and a duplicate or stale Event nudges nobody (see `@poc/events`' README). Home's dashboard hears `worker` and `account`; the Workers list hears `account` too, and a Worker's page its own Account's; an Account's Workers tab hears any `worker`, since any Worker's change can move them into or out of its list.
- The authoriser and the forwarder are `dev: false`: they run in AWS even on a personal stage under `sst dev`, so changing them means redeploying it.

## Infra

`infra/realtime.ts` declares:

- `Nudges`, an `sst.Linkable` holding the topic prefix, `poc/<stage>`. IoT has one endpoint per account and Region, shared by every stage, so the prefix keeps stages apart.
- `NudgesSecret`, an `sst.Linkable` holding the generated per-stage secret tokens are signed with (a `random.RandomPassword`, never committed).
- `Realtime`, with its authoriser linked to `Nudges` and `NudgesSecret`. Linking `Realtime` gives a server the endpoint and authoriser name, and `iot:Publish`.
- `nudgeLinks`, what links to them: `server` (`Realtime`, `Nudges` and `NudgesSecret`) for each App's server, and `publisher` (`Realtime` and `Nudges`, never the secret) for the forwarder and Worker's, Account's and Home's subscribers.
- `NudgeForwarder`, with no VPC and no retries.

## Tests

The unit tests cover the token and the authoriser's grants, the token route behind the real auth middleware, the forwarder's mapping and its swallowed failure, and the client core on a fake connection, fake timers and a fake visibility (coalescing, hidden tabs, reconnects, the first-connect rule and a refused token). `realtimeNudger` and `mqttConnect` stay thin and are exercised by e2e (`packages/e2e`, `nudges.spec.ts`), against the stub's broker.
