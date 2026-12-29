# @poc/frame

How the Shell and the Apps talk: the Bridge, `frame-ancestors`, Isolation, Location reports, the theme and links between Apps ([ADRs 0001–0003](../../docs/adr/), [0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md), [0007](../../docs/adr/0007-the-shell-tells-each-app-frame-its-theme.md), [0013](../../docs/adr/0013-how-an-app-links-to-another-apps-location.md)).

The contract lives in a framework-neutral core under `src/core/`, with a thin adapter per framework ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). Apps import only the adapters (`react-router`, `react-router.server`, `next`, `next.server`); the Shell’s side (`receive`, `shell`) depends on no router. Options such as `appSlugs` and `chooseTheme` are passed in so `@poc/frame` never depends on `@poc/chrome`.

## Wiring a React Router App

Worker’s `app/root.tsx` is the reference; Access wires the same through Next ([its README](../access/README.md)). What the code won’t tell you:

- **`isolationMiddleware()` runs after `@poc/auth`’s maintenance middleware ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)), then `@poc/auth`’s middleware, then `frameMiddleware`.** Isolation must put `frame-ancestors 'none'` on the auth middleware’s own sign-in redirects and pages, which never reach `frameMiddleware`.
- **Keep the catch-all `*` route** (a thrown 404), so the middleware and root loader run for every path.
- **Read root data with `useRootData`**, not `useRouteLoaderData("root")`: when a root middleware refuses a request before any loader runs (`@poc/fga`’s gate), the thrown response carries it so a refused page still reports its Location and follows the Shell’s theme.
- **Mount `useShellReport()`** in the root’s component and error boundary: it’s how the App hears the Shell’s `navigate` flag, which `ShellLink` needs.

## Linking to another App

`ShellLink` links to a Location in another App through the Shell ([ADR 0013](../../docs/adr/0013-how-an-app-links-to-another-apps-location.md)). It renders a `target="_top"` link to the Shell URL; while framed, a plain click (`isPlainClick`) sends the Shell a Navigation request once the Shell has flagged support with `navigate`. In Isolation, with no Shell origin, it renders a disabled link with no `href`.

- **Both sides check a Navigation request**: the Shell checks that it knows the App and the request is well-formed, and a Bridge checks again against its App’s `appSlugs` and `navigatePatterns` before leaving for the Shell URL.
- **`onOpen`** (such as marking a Notification read) runs on every click that opens the link, middle clicks included. A plain click waits for it to settle, a second at most, then navigates even if it failed.
- **Next’s `ShellLink` takes `shellOrigin` as a prop**, from `frameData(frame).shellOrigin` in a server component.

## Warning before the Shell leaves an App

A browser fires no `beforeunload` in a frame that’s removed, so an App can’t itself warn before the Shell’s navigation, a click on the App already showing (which resets it) or the browser’s Back takes it away. `useShellLeaveWarning(active, message?)` tells the Shell while there’s something to lose (`poc:leave-warning`), and the Shell asks first, showing `message`, or words of its own without one.

- **It covers only the Shell’s own navigation.** The App still blocks its own router’s, and listens for `beforeunload`, which covers the tab closing, a Bridged Shell’s links and Isolation, where the hook does nothing.
- **`active` must be state**, so that it re-renders as it changes: a check made only when asked never reaches the Shell.
- **Use it once in a page.** The Shell keeps only the last message from a frame.
- **Only the React Router adapter has it**, since no Next App has had anything to lose.

## The contract

An External App runs a vendored copy of these packages against the live Shell, so the contract must keep working across a skew of any length ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). Change it additively, with a capability flag where an App relies on new behaviour (such as `navigate` on `poc:report-location`). Where anything breaks, use expand and contract: the expand step raises the Contract level (`src/contract.ts`) and the contract step raises the Contract floor (`infra/platform.ts`). The contract surface is:

- **Messages** in both directions, and between a Bridge and its Bridged Shell: `src/message.ts`.
- **URLs each side builds into the other**: the App’s `/auth/login?returnTo=` and `/auth/*`, the Bridge served on a top-level load, and the Shell URL (`shellHref`, `shellPath`).
- **Auth** (`@poc/auth`): `sid` on every Session, the sign-out and Impersonation record shapes, lifetimes, and the three signed credentials — the Shell’s ([ADR 0091](../../docs/adr/0091-the-shell-proves-the-user-to-an-app-with-a-signed-assertion-carrying-its-auth0-id-token.md)), the MCP gateway’s ([ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)) and Home’s ([ADR 0107](../../docs/adr/0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)), all added additively (`packages/auth/src/core/*credential.ts`).
- **Deploy-time** (`packages/auth/src/infra.ts`): the `/poc/<stage>/platform/…` SSM parameter names and what `platformLinks()`, `platformBus()`, `platformBusArn()`, `platformMaintenance()` and `platformNetwork()` return, plus the Maintenance switch’s JSON shape (including its additive `planned` key, [ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md), [ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)) and `mappingTags`. `GatewayCredential` and `HomeCredential` may be empty when unpublished.
- **FGA** ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): `user:<lowercased email>` and the relations External Apps ask or write in `packages/fga/model/model.fga`. Contract level 2 added FGA; later relations were added additively.
- **Events published and received by External Apps** (`@poc/events`, [ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md), [ADR 0043](../../docs/adr/0043-an-external-app-hears-the-platforms-bus-by-a-rule-in-its-own-sst-app.md)): shapes change only by adding optional fields (anything else is a new `detail-type`), so Events don’t move the Contract floor. The exception is Time’s non-day leave units (`hours`, `calendarDays`, [ADR 0086](../../docs/adr/0086-a-policy-counts-each-type-in-days-or-hours-and-every-counted-day-stores-both.md)), which rely on [Time’s deploy order](../../external/time/README.md#the-deploy-order) rather than the Contract floor.
- **Tools** (`@poc/tools`): the two endpoints’ envelope (`packages/tools/src/envelope.ts`), `X-Poc-Credential`, status codes (including 503’s `maintenance` mark, where `unavailable` means nothing ran), and `can_use_tools` in FGA. Contract level 3 expands the listing’s `holidays` flag to `carriesHolidays` (Apps send both; the Shell honours either; floor stays at 2 until every deployed External App publishes level 3). Individual Tools are outside the contract: an App adds, renames or drops them by itself.
- **Nudges** (`@poc/nudge`, [ADR 0068](../../docs/adr/0068-an-external-apps-pages-are-nudged-by-the-platforms-forwarder-from-its-events.md)): the token route’s grant (`nudgeTokenLoader`), the authoriser’s `poc/<stage>/<app>` topic grant, the `{ kind, id }` Nudge shape, and `nudgingApps`.

Anything else may drift: `@poc/ui`, `@poc/chrome`’s Isolation chrome, and the `apps` list ([ADR 0023](../../docs/adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)).

## Things the code won’t tell you

- **`frameLoader` builds the fallback script on the server** and hands it over in the loader data. The script embeds `bridge.toString()`, which Vite’s server and client builds serialise differently, so building it in the component would fail hydration.
- **The Bridge is served on a top-level load** (`Sec-Fetch-Dest: document`), except on `/auth/*`.
- **Isolation** (`isolated()`) is honoured only on a dev server. An Isolated App lets every request through with `frame-ancestors 'none'`, even with `SHELL_URL` set, and redirects any other hostname (such as the `localhost` Vite prints) to `APP_URL`’s, since sign-in’s transaction cookie belongs to the hostname Auth0 calls back to.
- **Every message is guarded once on each side.** The Shell accepts a message only from the frame’s origin and window. An App accepts one only from the Shell’s origin and `window.parent`, and in Isolation accepts nothing.
- **The Shell asks for a report**, with the `navigate` flag, at mount and again on each frame’s first Location report, so the App re-reports once per load.
- **The Shell ends its loading indicator on an App’s first message of any type** (`useFrameReady`).
- **`proxySteps` drops a browser-sent User header** before any step runs, so a forged one never reaches a step or the route.
- **`next dev` gives the proxy `localhost`**, so `proxySteps` rebuilds the URL from `X-Forwarded-Host` or `Host`.
- **Next’s router has no fragment** and moves the address bar only after rendering. So Next’s Location reports read the whole Location from `window.location` as they send, on a change of path, query or fragment (`hashchange`), and of the title, which a client page often sets only once its data arrives.
- **The App’s `theme` cookie is a best-effort copy** for its next first paint. Safari blocks it when framed, which is why the Shell sends `poc:theme`.
