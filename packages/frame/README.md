# @poc/frame

How the Shell and the Apps talk: the Bridge, `frame-ancestors`, Isolation, Location reports, the theme and links between Apps ([ADRs 0001–0003](../../docs/adr/), [0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md), [0007](../../docs/adr/0007-the-shell-tells-each-app-frame-its-theme.md), [0013](../../docs/adr/0013-how-an-app-links-to-another-apps-location.md)).

The contract lives in a framework-neutral core under `core/`, with a thin adapter per framework ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). Apps import only the adapters (`react-router`, `react-router.server`, `next`, `next.server`); the Shell's side (`receive`, `shell`) depends on no router. Options such as `appSlugs` and `chooseTheme` are passed in, so `@poc/frame` never depends on `@poc/chrome`.

## Wiring a React Router App

Worker's `app/root.tsx` is the reference; Access wires the same through Next ([its README](../access/README.md)). What the code won't tell you:

- **`isolationMiddleware()` runs after `@poc/auth`'s maintenance middleware, which comes first ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)), then `@poc/auth`'s middleware, then `frameMiddleware`.** Isolation must put `frame-ancestors 'none'` on the auth middleware's own sign-in redirects and pages, which never reach `frameMiddleware`.
- **Keep the catch-all `*` route** (a thrown 404), so the middleware and root loader run for every path.
- **Read root data with `useRootData`**, not `useRouteLoaderData("root")`: when a root middleware refuses a request before any loader runs (`@poc/fga`'s gate), it's the data the thrown response carries, so a refused page still reports its Location and follows the Shell's theme.
- **Mount `useShellReport()`** in the root's component and error boundary: it's how the App hears the Shell's `navigate` flag, which `ShellLink` needs.

## Linking to another App

`ShellLink` links to a Location in another App through the Shell ([ADR 0013](../../docs/adr/0013-how-an-app-links-to-another-apps-location.md)). It renders a `target="_top"` link to the Shell URL; while framed, a plain click (`isPlainClick`) instead sends the Shell a Navigation request, once the Shell has flagged support with `navigate`. In Isolation, with no Shell origin, it renders a disabled link with no `href`.

- **Both sides check a Navigation request**: the Shell only for an App it has and a well-formed request, and a Bridge again against its App's `appSlugs` and `navigatePatterns` before leaving for the Shell URL.
- **`onOpen`** (such as marking a Notification read) runs on every click that opens the link, a middle click included. A plain click waits for it to settle, a second at most, then navigates even if it failed.
- **Next's `ShellLink` takes `shellOrigin` as a prop**, from `frameData(frame).shellOrigin` in a server component.

## The contract

An External App runs a vendored copy of these packages against the live Shell, so the contract must keep working across a skew of any length ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). Change it additively, with a capability flag where an App relies on the new behaviour (as `navigate` on `poc:report-location` is). Change it by expand and contract where anything breaks: the expand step raises the Contract level (`contract`, `src/contract.ts`) and the contract step raises the Contract floor (`contractFloor`, `infra/platform.ts`). The contract is:

- **Messages** in both directions, and between a Bridge and its Bridged Shell: `src/message.ts`.
- **URLs each side builds into the other**: the App's `/auth/login?returnTo=` and `/auth/*`, the Bridge served on a top-level load, and the Shell URL (`shellHref`, `shellPath`).
- **Auth** (`@poc/auth`): `sid` on every Session, the items of the sign-out and Impersonation records, and the lifetimes.
- **Deploy-time**: the `/poc/<stage>/platform/…` parameter names (`@poc/auth`'s `platformParameters` and `platformFgaParameters`) and what `platformLinks()`, `platformBus()`, `platformBusArn()` and `platformNetwork()` return. For Maintenance ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)), also the switch's parameter name (`maintenanceParameter`), the tags `npm run maintenance` finds an event source mapping by (`mappingTags`), and the read grant `platformMaintenance()` returns: added additively, so neither the Contract level nor the floor moved. The switch's value gained a top-level `planned` key for Planned Maintenance ([ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)), beside `suite` and `apps` and in their shape (`{ at, until?, message? }` per entry): additive too, since an older vendored reader drops it and so never shuts anything early, so neither moved.
- **FGA** ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), which an External App asks itself: `can_view` on `app:<slug>`, `administrator` on `platform:poc`, and a User as `user:<lowercased email>`. Contract level 2 added these. `can_view_legal_entities` on `account:<id>`, which Entities asks ([ADR 0062](../../docs/adr/0062-account-roles-are-relations-on-the-account-and-entities-filters-by-account.md)), was added additively, so neither the Contract level nor the floor moved. So were, for Time ([ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)), `viewers_of` on `app:<slug>`, by which Time's viewers are the Worker App's; `can_view` on `worker:<id>` and on `account:<id>`; and ListObjects for `can_view` on `worker`. So were, for Time's Leave and Absence ([ADR 0071](../../docs/adr/0071-time-asks-two-derived-relations-on-the-worker-and-nobody-decides-their-own-request.md)), `account_approver`, `can_manage_time` and `can_decide_time` on `worker:<id>`.
- **Events an External App publishes** (`@poc/events`, [ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)): Holidays' `poc.holidays` (`Sync finished`, and its Country-year snapshots `Holidays changed` and `Holidays announced`, added additively, [ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md)), Entities' `poc.entities`, and Time's `poc.time` (its Types and Time off, whose detail gained `typeName` additively for the Inbox's wording, [ADR 0072](../../docs/adr/0072-the-inbox-finds-an-apps-recipients-by-asking-fgas-listusers.md)). An Event's shape changes only by adding fields, and a change that can't is a new `detail-type`, so an Event never moves the Contract floor.
- **Events an External App receives** (`@poc/events`, [ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)): for Entities, `poc.account`'s detail-types, `Account announced` included, `poc.holidays`' Country-year snapshots (ADR 0055), and `poc.worker`'s `Worker added`, `changed`, `archived`, `restored` and `announced` ([ADR 0064](../../docs/adr/0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)). They change by the same rule, so they never move the Contract floor either.

Anything else may drift: `@poc/ui`, `@poc/chrome`'s Isolation chrome, and the `apps` list ([ADR 0023](../../docs/adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)).

## Things the code won't tell you

- **`frameLoader` builds the fallback script on the server** and hands it over in the loader data. The script embeds `bridge.toString()`, which Vite's server and client builds serialise differently, so building it in the component would fail hydration.
- **The Bridge is served on a top-level load** (`Sec-Fetch-Dest: document`), except on `/auth/*`.
- **Isolation** (`isolated()`) is honoured only on a dev server. An Isolated App lets every request through with `frame-ancestors 'none'`, even with `SHELL_URL` set, and redirects any other hostname (such as the `localhost` Vite prints) to `APP_URL`'s, since sign-in's transaction cookie belongs to the hostname Auth0 calls back to.
- **Every message is guarded once on each side.** The Shell accepts a message only from the frame's origin and window. An App accepts one only from the Shell's origin and `window.parent`, and in Isolation accepts nothing.
- **The Shell asks for a report**, with the `navigate` flag, at mount and again on each frame's first Location report, so the App re-reports once per load.
- **The Shell ends its loading indicator on an App's first message of any type** (`useFrameReady`).
- **`proxySteps` drops a browser-sent User header** before any step runs, so a forged one never reaches a step or the route.
- **`next dev` gives the proxy `localhost`**, so `proxySteps` rebuilds the URL from `X-Forwarded-Host` or `Host`.
- **Next's router has no fragment** and moves the address bar only after rendering. So Next's Location reports read the whole Location from `window.location` as they send, on a change of path, query or fragment (`hashchange`), and of the title, which a client page often sets only once its data arrives.
- **The App's `theme` cookie is a best-effort copy** for its next first paint. Safari blocks it when framed, which is why the Shell sends `poc:theme`.
