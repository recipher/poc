# @poc/nudge

Nudges: what an App tells its open pages when a record changes (see `nudgeKinds` in `src/index.ts`), so pages showing that kind of record refetch without a reload ([ADR 0016](../../docs/adr/0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)). A Nudge is `{ kind, id }` and carries no record data: loaders stay the only way data reaches a page. Each App has one topic, `poc/<stage>/<app>`, on the stage’s `Realtime` (AWS IoT Core over WebSockets). Servers publish, and browsers only subscribe.

`@poc/nudge/client` is framework-neutral ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)); see `package.json` and `src/` for entry points and exports.

## Making a page live

1. Add the App to `nudgingApps` (`src/index.ts`): tokens for any other App are refused.
2. Add a token route exporting `nudgeTokenLoader("<app>")` as its loader (see Account’s `routes/nudge-token.ts`). Keep it out of `/auth/`, which the auth middleware lets through signed out: root middleware runs for resource routes too, so only a live Session reaches the loader.
3. Link `nudgeLinks.server` (`infra/realtime.ts`) to the App’s server. An External App links `platformLinks({ stage, slug, nudges: true })` instead—which rebuilds `Realtime`, `Nudges` and `NudgesSecret` from SSM without granting publish permissions ([ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md))—and vendors `@poc/nudge`.
4. Call `useNudges` in the page (`@poc/nudge/react-router`). Passing `id` filters to a single record; `revalidate()` reruns every active loader, so a list in a layout revalidates the detail page beside it too. `useNudges` sets `<html data-nudges>` for e2e to wait on, and `revalidatingForNudge()` lets a route’s `shouldRevalidate` skip Nudge-triggered revalidation (as Home’s `routes/answers.tsx` does for cross-App HTTP reads).

## Who nudges

- **Owning Apps’ pages**: `NudgeForwarder` (`infra/realtime.ts`, `src/server/forwarder.ts`) listens on the Bus and publishes each Event as a Nudge on the owning App’s topic. Events go out only after the write commits, so pages refetch committed data without adding latency to writes.
- **External Apps’ pages**: the same forwarder maps Time’s, Track’s and Files’ Events to Nudges on each External App’s topic (`src/server/forwarder.ts`; [ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md), [ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)). An External App only subscribes: it never holds `iot:Publish` or the publisher links, and its Copy changes nudge nobody.
- **Receivers’ pages** (Copies in Worker, Account and Home): `<App>Subscriber` nudges its own topic once `applyToCopy` has changed a row, so pages never refetch before their Copy updates (see [`@poc/events`](../events/README.md#how-an-app-receives-events)). A list whose membership depends on another kind (such as an Account’s Workers or Legal Entities tab) listens to every Nudge of that kind.
- **The authoriser and forwarder are `dev: false`**: they run in AWS even on a personal stage under `sst dev`, so changing them requires redeploying.

## Things the code won’t tell you

- **AWS IoT Core has one endpoint per account and Region**, shared by every stage, so the `poc/<stage>` topic prefix (`infra/realtime.ts`) is what keeps stages apart. Server link properties are published to SSM in `infra/platform.ts` (the secret as a `SecureString`) for External Apps.
- **The authoriser throws to refuse**, on an expired, forged or other-App token: returning no grants would still let the connection open. It grants subscribe on the token’s App topic alone and nothing to publish.
- **A connection lasts an hour, then IoT closes it**, and the client reconnects with a fresh token. `refreshAfterInSeconds` is set past the hour because a refresh re-runs the authoriser on the same, long-expired 15-minute token.
- **Nothing replays a Nudge sent before the page subscribed.** The first connect revalidates only if it is more than `firstConnectGrace` after the page rendered its data, and each reconnect revalidates once for Nudges missed meanwhile.
- **Bursts coalesce and hidden tabs wait**: at most one revalidation runs and one waits, so a reseed’s dozens of Nudges cost a page two, and a hidden tab revalidates once when shown.
- **A refused token stops the client; anything else retries.** `fetchGrant` doesn’t follow redirects: only the auth middleware’s redirect (signed out), 401, 403 or 404 count as refused. A 5xx (such as a cold start’s 502) or a failed fetch retries with backoff.
- **mqtt.js doesn’t reconnect by itself**, since a reconnect needs a fresh token: IoT refuses a bad token by closing the socket, and the client core reconnects. `mqtt` loads on first use, in the browser only.
- **Reading a missing link from `Resource` throws**, so `nudgeLinks()`, `nudgePublisherLinks()` and `realtimeNudger` check first; without the links the token route answers 404 and the nudger does nothing.

## Tests

Unit tests run the client core on a fake connection, fake timers and a fake visibility. `realtimeNudger` and `mqttConnect` stay thin and are exercised by e2e (`nudges.spec.ts`) against the stub’s broker.
