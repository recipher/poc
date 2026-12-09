# @poc/frame

How the Shell and the Apps talk: the Bridge, `frame-ancestors`, Isolation, Location reports, the theme and links between Apps ([ADRs 0001–0003](../../docs/adr/), [0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md), [0007](../../docs/adr/0007-the-shell-tells-each-app-frame-its-theme.md), [0013](../../docs/adr/0013-how-an-app-links-to-another-apps-location.md)).

The contract lives in a framework-neutral core under `core/`, with a thin adapter per framework ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). Apps import only the adapters: `react-router` and `react-router.server`, or `next` and `next.server`. The Shell's side (`receive`, `shell`) depends on no router.

## Wiring a React Router App

An App's root:

1. Builds one `FrameOptions` (`{ slug, signOutUrl: auth.signOutUrl, appSlugs: apps.map((app) => app.slug) }`, `apps` from `@poc/chrome/apps`) and passes it to `frameMiddleware` and `frameLoader`. `appSlugs` are the Apps a link may leave the Bridge for; passing them in, like `chooseTheme` below, keeps `@poc/frame` from depending on `@poc/chrome`.
2. Runs its middleware in this order: `isolationMiddleware()`, then `auth.middleware` (`@poc/auth`), then `frameMiddleware`. `isolationMiddleware` must come first, because it puts `frame-ancestors 'none'` on the auth middleware's own sign-in redirects and pages, which never reach `frameMiddleware`.
3. Puts `<BridgeFallback />` in its `<head>`.
4. Calls `useShellReport()` and `useShellTheme(chooseTheme)` in its component and error boundary. `chooseTheme` comes from `@poc/chrome/theme`; passing it in keeps `@poc/frame` from depending on `@poc/chrome`.
5. Keeps its catch-all `*` route, which throws a 404, so the middleware and root loader run for every path.
6. Reads its root's data in `Layout`, component and error boundary with `useRootData<typeof loader>()`, not `useRouteLoaderData("root")`: it is the loader's data or, when a root middleware refused the request before any loader ran (`@poc/fga`'s App gate), the data that thrown response carries. The frame's hooks read the Shell's origin and the fallback script through it, so a refused page still reports its Location and follows the Shell's theme.

Access wires the same steps through Next: see [its README](../access/README.md).

## Linking to another App

`ShellLink` from `@poc/frame/react-router` links to a Location in another App through the Shell ([ADR 0013](../../docs/adr/0013-how-an-app-links-to-another-apps-location.md)):

```tsx
<ShellLink app="account" to={`/accounts/${id}`} className="underline">
  {name}
</ShellLink>
```

- It renders `<a href={shellUrl} target="_top">`, the URL built with `shellHref(shellOrigin, slug, location)` from `@poc/frame/shell` on the root loader's `shellOrigin`.
- While framed, a plain click (left button, no modifier keys, not `defaultPrevented`) sends the Shell a Navigation request, `poc:navigate` with `{ slug, path, search, hash }`, once the Shell has flagged support with `navigate: true` on `poc:report-location`. Every other click follows the `href`.
- Without a Shell origin (Isolation) it renders `<a role="link" aria-disabled="true">` with no `href`.
- The Shell takes the request with `useNavigateRequest` (`receive`), and builds the Shell URL itself with `shellPath`, only for an App it has (`findApp`) and a well-formed request (`isNavigateMessage`). A Bridged Shell passes it to its Bridge, which checks it again the same way (the slug against the `appSlugs` its App's `FrameOptions` gave it, the parts against `navigatePatterns`) before leaving for the Shell URL.
- A plain click is `@poc/frame/click`'s `isPlainClick(event)`: the left button with no modifier keys. The Shell's bell and its toasts take the same clicks over.
- `onOpen`, optional, runs on every click that opens the link (a middle click's `auxclick` included), such as marking a Notification read. A plain click that becomes a Navigation request waits for it to settle, or a second at most (`OPEN_WAIT_MS`), and sends the request even if it fails. Any other click follows the `href` without waiting.
- `ShellLink` from `@poc/frame/next` does the same, but takes the Shell's origin as a `shellOrigin` prop, as that adapter's hooks do: a server component passes in `frameData(frame).shellOrigin`. It too needs `useShellReport` mounted.

## The contract

An External App runs a vendored copy of these packages against the live Shell, so the following must keep working across a skew of any length ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)). Change it additively, with a capability flag where an App relies on the new behaviour (as `navigate` on `poc:report-location` does). Change it by expand and contract where anything breaks: the expand step raises the Contract level (`contract`, from `@poc/frame/contract`) and the contract step raises the Contract floor (`contractFloor`, in the platform's `infra/platform.ts`).

- **Messages** (`message.ts`), in both directions and between a Bridge and its Bridged Shell: `poc:location`, `poc:sign-in-required`, `poc:sign-out-required`, `poc:report-location` with `navigate`, `poc:navigate` with `navigatePatterns`, and `poc:theme`.
- **URLs each side builds into the other**: the App's `/auth/login?returnTo=` (`signInUrl`) and `/auth/*`, the Bridge served on a top-level load, and the Shell URL (`shellHref`, `shellPath`).
- **Auth** (`@poc/auth`): `sid` on every Session, the items of the sign-out and Impersonation records (the Impersonation record's User is its `id`, `name` and `email`), and the lifetimes.
- **Deploy-time**: the `/poc/<stage>/platform/…` parameter names, the Bus's (`/poc/<stage>/platform/bus/name` and `…/arn`) among them, and what `platformLinks()` and `platformBus()` return; and the network's, under `/poc/<stage>/platform/network/…` (`vpc-id`, `private-subnet-ids`, `nat-security-group-id`), and what `platformNetwork()` returns; and on stages with Auth0 FGA, the store's, under `/poc/<stage>/platform/fga/…` (`api-url`, `issuer`, `store-id`, `model-id`: `platformFgaParameters(stage)`).
- **FGA** ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), which an External App asks itself: `can_view` on `app:<slug>`, whether a User sees the App, and `administrator` on `platform:poc`, with a User known as `user:<lowercased email>`. Contract level 2 added these.
- **Events an External App publishes** (`@poc/events`, [ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)): Holidays' `Sync finished`, from `poc.holidays`, and its `detail`'s shape. An Event's shape changes only by adding fields, and a change that can't is a new `detail-type`, so an Event never moves the Contract floor.

Anything else may drift: `@poc/ui`, `@poc/chrome`'s Isolation chrome, and the `apps` list ([ADR 0023](../../docs/adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)).

## Things the code won't tell you

- **`frameLoader` builds the fallback script on the server** and hands it over in the loader data. The script embeds `bridge.toString()`, which Vite's server and client builds serialise differently, so building it in the component would fail hydration.
- **The Bridge is served on a top-level load** (`Sec-Fetch-Dest: document`), except on `/auth/*`.
- **Isolation** (`isolated()`) is honoured only on a dev server. An Isolated App lets every request through with `frame-ancestors 'none'`, even with `SHELL_URL` set, and redirects any other hostname (such as the `localhost` Vite prints) to `APP_URL`'s, since sign-in's transaction cookie belongs to the hostname Auth0 calls back to.
- **Every message is guarded once on each side.** The Shell accepts a message only from the frame's origin and window. An App accepts one only from the Shell's origin and `window.parent`, and with no Shell origin (in Isolation) accepts nothing.
- **The App hears the Shell's `navigate` flag through the root's `useShellReport`**, which stores it for the whole page, so `ShellLink` needs that hook mounted. The Shell asks for a report, with the flag, at mount and again on each frame's first Location report, so the App re-reports once per load.
- **The Shell ends its loading indicator on an App's first message of any type** (`useFrameReady`).
- **`proxySteps` drops a browser-sent User header** before any step runs, so a forged one never reaches a step or the route.
- **`next dev` gives the proxy `localhost`**, so `proxySteps` rebuilds the URL from `X-Forwarded-Host` or `Host`.
- **Next's router has no fragment** and moves the address bar only after rendering. So Next's Location reports read the whole Location from `window.location` as they send, on a change of path, query or fragment (`hashchange`), and of the title, which a client page often sets only once its data arrives.
- **The App's `theme` cookie is a best-effort copy** for its next first paint. Safari blocks it when framed, which is why the Shell sends `poc:theme`.
