# @poc/nudge

Nudges: what an App tells its open pages when a Worker, Account, Legal Entity, Pay group, Pay run, Transfer or File request changes, so a page showing that kind of record fetches its data again without a reload ([ADR 0016](../../docs/adr/0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)). A Nudge is `{ kind, id }` and carries no record data: loaders stay the only way data reaches a page. Each App has one topic, `poc/<stage>/<app>`, on the stage's `Realtime` (AWS IoT Core over WebSockets). Servers publish, and browsers only subscribe.

## Exports

- **`@poc/nudge`**: shapes only, safe anywhere: the `Nudge` schema, `nudgingApps` (the Apps that may hold a topic), `kindBySource` and `topicFor`.
- **`@poc/nudge/server`**: the `Nudger` port with `realtimeNudger` and `memoryNudger`, `bestEffort`, the token (`mintToken`, `verifyToken`), the `Realtime` authoriser and the Bus forwarder.
- **`@poc/nudge/client`**: the framework-neutral browser core ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)), `createNudgeClient`, `fetchGrant` and `mqttConnect`.
- **`@poc/nudge/react-router`**: `useNudges({ kinds, id? })`, wired to `useRevalidator`. It puts the connection's status on `<html data-nudges>`, which e2e waits on. `revalidatingForNudge()` tells a route's `shouldRevalidate` that a Nudge is why, so a loader that reads another App over HTTP, as Home's `routes/answers.tsx` does, can sit it out.
- **`@poc/nudge/react-router.server`**: `nudgeTokenLoader(app)`, an App's token route's loader.
- **`handlers/`**: the Lambdas `infra/realtime.ts` points at.

## Making a page live

1. An App new to Nudges goes in `nudgingApps`: a token for any other App is refused.
2. Give the App a token route, `route("nudges/token", "routes/nudge-token.ts")` exporting `nudgeTokenLoader("<app>")` as its loader, as Account's does. Keep it out of `/auth/`, which the auth middleware lets through signed out: the root's middleware runs for resource routes too, so only a live Session reaches the loader.
3. Link `nudgeLinks.server` (from `infra/realtime.ts`) to the App's server. An External App links `platformLinks({ stage, slug, nudges: true })` instead, which rebuilds `Realtime`, `Nudges` and `NudgesSecret` from what the platform publishes to SSM, granting nothing ([ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)), and vendors `@poc/nudge`.
4. Call `useNudges({ kinds: ["account"] })` in the page. A detail page names its record, `useNudges({ kinds: ["account"], id: account.id })`, and passes by Nudges for others. `revalidate()` reruns every active loader, so a list in a layout revalidates the page open beside it too.

## Who nudges

- **Owning Apps' pages**: `NudgeForwarder`, a Lambda on the Bus filtered on `poc.worker` and `poc.account`, publishes each Event as a Nudge on the owning App's topic: a record's Events, and its Notes' (`Worker note added`, `Account note added`), for the record they name by id. An Event goes out only after its write commits, so the page refetches committed data, and writes don't publish Nudges themselves, so their latency is unchanged.
- **External Apps' pages** (Time's, Track's and Files'): the same forwarder, its rule widened to `poc.time`, publishes each `Time off added` and `Time off changed` as a Nudge about the Worker its `timeOff` names, each `Working pattern added`, `changed` and `removed` about the Worker its `workingPattern` names, and each `Timesheet day changed` about the Worker its `timesheetDay` names, on Time's topic ([ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)). Type Events, `Time off announced`, `Carry-over expiring`, `Requirement not yet booked` and `Timesheet missing` nudge nobody. Track's are nudged the same way, the rule widened to `poc.track`: each `Pay run added`, `Pay run changed`, `Milestone changed` and `Note added` is a Nudge `{ kind: "pay-run", id }` naming the Event's `payRunId`, on Track's topic; `Pay run announced` nudges nobody. And so are Files', the rule widened to `poc.files`: each of its Events but the reminders is a Nudge `{ kind: "transfer", id }` or `{ kind: "file-request", id }`, by the `transferId` or `fileRequestId` it names and nothing else, on Files' one topic ([ADR 0117](../../docs/adr/0117-files-announces-what-happened-to-a-transfer-never-what-was-in-it.md)). An External App only subscribes: it never holds `iot:Publish` or the publisher links, and its Copy changes nudge nobody.
- **Receivers' pages** (Copies in Worker, Account and Home): the App's `<App>Subscriber` nudges its own topic once `applyToCopy` has changed a row, so a page never refetches before its Copy has the change (see [`@poc/events`](../events/README.md#how-an-app-receives-events)). A page that lists records whose membership depends on another kind (an Account's Workers and Legal Entities tabs) hears every Nudge of that kind, not just its own record's.
- **The authoriser and the forwarder are `dev: false`**: they run in AWS even on a personal stage under `sst dev`, so changing them means redeploying it.

## Infra

`infra/realtime.ts` declares `Nudges` (the topic prefix), `NudgesSecret` (the generated per-stage token secret), `Realtime` with its authoriser, `NudgeForwarder`, and `nudgeLinks`: `server` for each App's server, and `publisher` (never the secret) for the forwarder and the subscribers. `infra/platform.ts` publishes the server links' properties (`nudgeServerLinkProperties`) under `/poc/<stage>/platform/…`, the secret a `SecureString`, for an External App to rebuild. IoT has one endpoint per account and Region, shared by every stage, so the prefix is what keeps stages apart.

## Things the code won't tell you

- **The authoriser throws to refuse**, on an expired, forged or other-App token: returning no grants would still let the connection open. It grants subscribe on the token's App topic alone and nothing to publish.
- **A connection lasts an hour, then IoT closes it**, and the client reconnects with a fresh token. `refreshAfterInSeconds` is set past the hour because a refresh re-runs the authoriser on the same, long-expired 15-minute token.
- **Nothing replays a Nudge sent before the page subscribed.** The first connect revalidates only if it's more than `firstConnectGrace` after the page rendered its data, and each reconnect revalidates once for the Nudges missed meanwhile.
- **Bursts coalesce and hidden tabs wait**: at most one revalidation runs and one waits, so a reseed's dozens of Nudges cost a page two, and a hidden tab revalidates once when shown.
- **A refused token stops the client; anything else retries.** `fetchGrant` doesn't follow redirects: only the auth middleware's redirect (signed out), 401, 403 or 404 count as refused. A 5xx, such as a cold start's 502, or a failed fetch is retried with backoff.
- **mqtt.js doesn't reconnect by itself**, since a reconnect needs a fresh token: IoT refuses a bad token by closing the socket, and the client core reconnects. `mqtt` loads on first use, in the browser only.
- **Reading a missing link from `Resource` throws**, so `nudgeLinks()`, `nudgePublisherLinks()` and `realtimeNudger` check first; without the links the token route answers 404 and the nudger does nothing.

## Tests

The unit tests run the client core on a fake connection, fake timers and a fake visibility. `realtimeNudger` and `mqttConnect` stay thin and are exercised by e2e (`nudges.spec.ts`), against the stub's broker.
