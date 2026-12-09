# @poc/chrome

The navigation and header around a page, shared so an Isolated App can draw the Shell's ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)). Everything takes plain props: chrome never works out the current App from the router. The Shell's `ShellLayout` does that from its route.

`apps.ts` is the registry of Apps (each App's slug, `placement`, whether it's `gated` and whether it `notifies`) and of Unmigrated Applications, with `findApp`, `findUnmigrated` and `isVisible`; the Shell, the Inbox and each App's frame options all read it. An App with `placement: "header"` (the Inbox, Settings) has no sidebar entry: while it's current the sidebar selects nothing. An Unmigrated Application ([ADR 0041](../../docs/adr/0041-unmigrated-applications-are-listed-as-links-that-leave-the-shell.md)) holds no address: the sidebar takes it with one, as an `UnmigratedEntry`, and then `onLeave` hears its entry chosen first, or without one, and then its entry is inert.

**FGA decides which Apps a User sees** ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)). A `gated` App or Unmigrated Application is shown only to a User FGA says may view it; Home, the Inbox and Settings aren't gated, and nor is an Unmigrated Application without `gated`. The chrome takes `VisibleApps`: the gated slugs the User sees, Apps' and Unmigrated Applications', or `"unavailable"` when FGA didn't answer (`@poc/fga`'s `appsVisibleTo` and `visibleAppsOf` give it). The sidebar, the Inbox's folders and Settings' Notification rows all filter on `isVisible`. While FGA is unavailable the sidebar shows only the ungated entries, with "Couldn't load your Apps" and Try again (`onRetry`; by default it reloads the page).

`NotPermitted` is what a gated App shows, in place of any page, to a User FGA says may not view it; its `reason` says why, defaulting to "only Administrators". `FgaUnavailable` is what a gated React Router App's error boundary shows when its gate's FGA didn't answer (`isFgaUnavailable(error)` recognises the gate's 503), never Not permitted; `isNotPermitted(error)` recognises the App gate's 403 (`@poc/fga/react-router.server`'s `appGate`), for which it shows `NotPermitted`. A gated React Router App's error boundary shows both through `GateRefusal` when `isGateRefusal(error)`. `one-record`'s `oneRecordOutlet` and `useOneRecord` tell a list layout's pages that the User sees one record, for the profile split.

## The Notification bell

`components/notification-bell`'s `NotificationBell` is the header's bell ([ADR 0020](../../docs/adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)), drawn from props only: chrome never imports Novu or `@poc/notifications`. `AppHeader` and `AppLayout` take it as `bell`.

- **Without `bell`** it's an inert, disabled bell. That's what an Isolated App's header shows, so Worker, Account and Access never hold Novu's secret.
- **With `bell`**, `data-connected="true"` marks it live, which e2e waits for. Opening the sheet calls `onOpen`, so the owner can load the latest each time; the owner passes only Notifications that aren't done, with `loadedAt`, which row times are shown as of.
- **Each row is an `<a>`**, so modified and middle clicks open a new tab as links do. A plain click (`@poc/frame/click`'s `isPlainClick`) closes the sheet, and the handler may `preventDefault` to navigate itself, as the Shell does: in place, or in a Bridged Shell by a Navigation request to its Bridge.

## The Assistant's button

`components/assistant-button`'s `AssistantButton` is the header's speech bubble, between the theme toggle and the bell. `AppHeader` and `AppLayout` take it as `assistant`, a `LiveAssistant`: whether the panel is open (shown as pressed) and how to toggle it. The panel itself is `@poc/assistant`'s, which the Shell places.

- **Without `assistant`** it's drawn but disabled, as the bell is. That's what an Isolated App's header shows, so no App depends on `@poc/assistant`.

## The user menu and Impersonation

`AppLayout` and `AppHeader` take `impersonation` ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)) as `@poc/auth`'s `getImpersonation` hands it on. An Isolated App passes it through `isolationData(request, user, visibleApps, impersonation)`, so its header offers the same menu, dialog and "Switch back", posting to the App's own routes. While impersonating, the menu's only action is "Switch back", with no sign-out. Settings' entry (`settings`, an `AppLink`) is inert where it has nowhere to go, as in another App's Isolation.

- **The start, switch-back and sign-out forms sit in the header** with `target="_top"`; the portaled menu, sheet and dialog reach them through `form`.
- **Switching back notes the top window's address as it's clicked**, since the Shell follows its App's Location behind React's back: `window.location.href`, unless `AppLayout` is given `topWindowUrl`. A Bridged Shell gives it, so it returns to the Own URL the Bridge shows rather than its own marked Shell URL.

## The theme script

Every package's root `Layout` (the Shell and each App):

- puts `ThemeScript` in `<head>` before `<Meta />` and `<Links />` (and an App's `<BridgeFallback />`);
- gives `<html>` `suppressHydrationWarning`.

The script sets `<html>`'s `dark` class and `color-scheme` before anything paints. At the top level it follows system changes and rechecks on `visibilitychange`, so a tab catches up with a choice made in another. Framed, it applies the theme once and adds no listeners: the Shell's `poc:theme` keeps the App in step (see `@poc/frame`).

## Things the code won't tell you

- **`theme-script` imports no React**, so a React Server Component (Access's root layout) can render `ThemeScript` and read the theme.
- **`not-permitted` uses no hooks and isn't `"use client"`**, so Access's server root layout can render it.
- **`isolation` holds no components**, so a server component can call `isolationData`. `components/isolated-layout` is `"use client"`, so a server layout can render `ChromeInIsolation`.
- **An Isolated App's own entry is `{ href: "/" }`, not a `NavLink`**, because a `NavLink` to `/` is current only at `/`.
- **`AppLayout`'s chain imports nothing from `react-router` at runtime**: a `to` link is drawn with the `Link` and `NavLink` its caller passes as `router` (the Shell does). So the Next.js Apps, whose links are all `href`s, don't ship the router (about 11 KB gzipped). A `to` link without `router` throws.
- **`ThemeToggle` has its own `TooltipProvider`**, so the Shell needs none.
- **`@poc/ui`'s `globals.css` scans this package's source** for Tailwind classes.
