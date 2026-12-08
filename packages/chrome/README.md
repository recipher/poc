# @poc/chrome

The navigation and header around a page, shared so an Isolated App can draw the Shell's ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)). Everything takes plain props: chrome never works out the current App from the router. The Shell's `ShellLayout` does that from its route.

`apps` is the registry of Apps, with each App's optional `role` and `canSee(app, roles)`, and `appSlugs`, every App's slug, which each App's frame options take as the slugs a Navigation request may name. An App with `placement: "footer"` (Service) is pinned to the bottom of the sidebar, still inside the one "Apps" navigation. An App with `placement: "header"` (the Inbox, reached from the bell, and Settings, from the user menu) has no sidebar entry at all: while it's current the sidebar selects nothing, and otherwise it's an App like any other, framed at `/inbox` and a `ShellLink` target. An App with `separated: true` (Holidays) has a line between it and the entries above it. An App with `notifies: true` (Worker, Account, Holidays) has Notifications made about its records; `notifyingApps` lists them, the Inbox's folders (each User has those of the ones they `canSee`, so only Administrators have Holidays'), and `NotifyingAppSlug` is their slugs' type. Holidays and Access have `role: "administrator"`.

`unmigratedApplications` lists the Unmigrated Applications (`UnmigratedApplication`: a `slug` that names no App, a `label`, an `href`, its address outside the Shell, and an `icon`). It's empty: no application outside the Shell exists to list yet, and the Shell handles one all the same once it's added. `findUnmigrated(slug)` finds one by its slug, as `findApp` finds an App. `AppLayout` and `AppSidebar` take them as `unmigrated`, listed after a line below the main Apps (above the footer), each an `<a>` to its `href` with `target="_top"`, so it leaves the Shell and any Bridge, and is never current. `onLeave` hears one chosen before the browser leaves: the Shell records it as a Page view. An Isolated App passes none.

`time-ago`'s `timeAgo(iso, now)` is how long ago a Notification was ("5 minutes ago", "yesterday"), as the bell's rows and the Inbox's say it.

`components/not-permitted`'s `NotPermitted` is what an App only Administrators can use shows a User who isn't one, in place of any page, when their Session for the App and the Shell's disagree. It takes the App's label.

## The Notification bell

`components/notification-bell`'s `NotificationBell` is the header's bell ([ADR 0020](../../docs/adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)), drawn from props only: chrome never imports Novu or `@poc/notifications`. `AppHeader` and `AppLayout` take it as `bell` (a `LiveBell`), and draw it between the theme toggle and the user menu.

- **Without `bell`** it's inert: a disabled ghost bell, with no badge or sheet. That's what an Isolated App's header shows (`IsolatedLayout` passes none), so Worker, Account and Access never hold Novu's secret.
- **With `bell`**: a red `bg-destructive` badge of `unread` (none at zero, "99+" past 99), and `data-connected="true"` while `connected`, which e2e waits for. It opens a right-hand sheet (`w-96`, full width on small screens) titled "Notifications": "N unread" or "You're all caught up", "Mark all read" (disabled at zero, calling `onMarkAllRead`), the first 10 of `notifications` (`sheetLimit`) split into New (unread) and Earlier (read, muted), each the App's icon (from `apps`), the subject, the sentence and "App · time", then a primary "View all in Inbox" linking to `inbox`. "Nothing yet. Changes to what you own appear here." when there are none. While `notifications` is `undefined` it says it's loading.
- **Opening the sheet** calls `onOpen`, so the owner can load the latest each time, and closing it calls `onClose`; the owner keeps the latest live in between (the Shell reloads them on each change to the count). Pass in only Notifications that aren't done, with `loadedAt`, when they loaded: rows show their times as of then.
- **Each row is an `<a>`** to its `link` (a `BellLink`: a Shell URL's `href`, and its `target`), so modified and middle clicks open a new tab as links do. A row with no `link` is an `aria-disabled` link that does nothing. `onChoose(notification, event)` hears every click that opens a row (`auxclick` too), and `onViewAll(event)` the Inbox link's. A plain click (`@poc/frame/click`'s `isPlainClick`: left button, no modifier keys) closes the sheet, and the handler may `preventDefault` to navigate itself, as the Shell does: in place, or in a Bridged Shell by asking its Bridge with a Navigation request, as an App's `ShellLink` does.

## The user menu and Impersonation

`AppLayout` and `AppHeader` take `impersonation` (ADR 0015), as `@poc/auth`'s `getImpersonation` hands it on; the Shell's `ShellLayout` passes it through from its root loader, and an Isolated App's root passes it to `isolationData`, whence `ChromeInIsolation` and `IsolatedLayout` pass it on, so its header offers the same menu, dialog and "Switch back", posting to the App's own routes. With `offered`, the menu and the small-screen sheet add "Sign in as…", which opens `components/impersonation`'s `SignInAsDialog`: it fetches `GET /auth/impersonation` each time it opens, and choosing a User submits the start form. With an `impersonator`, `user` is the Impersonated User: the trigger reads "Alice signed in as Bob", the menu shows Bob's email, and its only action is "Switch back to Alice". There's no sign-out form then.

The menu and the sheet start with **Settings**, above "Sign in as…" and Sign out, or above Switch back while impersonating. `AppHeader` takes it as `settings` (an `AppLink`), and `AppLayout` passes Settings' entry in its `links`: a router link (`to`) the Shell follows in place, an `href` in the window its `target` names (a Bridged Shell's, to the top), or none, which leaves it inert, as in another App's Isolation. In Settings' own Isolation it goes to Settings' `/`.

The start and switch-back forms sit in the header beside the sign-out form, with `target="_top"`, and the portaled menu, sheet and dialog reach them through `form`, as sign-out does. Switching back notes the top window's address in its form as it's clicked, since the Shell follows its App's Location behind React's back: `window.location.href`, unless `AppLayout` is given `topWindowUrl`. A Bridged Shell's `ShellLayout` gives it, from its root loader's `appUrls`, so it returns to the Own URL the Bridge shows (`ownHref` from `@poc/frame/shell`) rather than its own marked Shell URL. The routes' paths, `ImpersonationCandidate` and `ImpersonationState` come from `@poc/frame/impersonation`, shared with `@poc/auth`.

## The theme script

Every package's root `Layout` (the Shell and each App):

- puts `ThemeScript` in `<head>` before `<Meta />` and `<Links />` (and an App's `<BridgeFallback />`);
- gives `<html>` `suppressHydrationWarning`.

The script sets `<html>`'s `dark` class and `color-scheme` before anything paints, so before hydration. With no choice, a page follows the system. At the top level it shows the theme again when the system changes and on `visibilitychange`, so a tab catches up with a choice made in another. Framed, it applies the theme once and adds no listeners: the Shell's `poc:theme` keeps the App in step (see `@poc/frame`).

## Things the code won't tell you

- **`theme-script` imports no React**, so a React Server Component (Access's root layout) can render `ThemeScript` and read the theme.
- **`not-permitted` uses no hooks and isn't `"use client"`**, so Access's server root layout can render it.
- **`isolation` holds no components**, so a server component can call `isolationData`. `components/isolated-layout` is `"use client"`, so a server layout can render `ChromeInIsolation`.
- **An Isolated App's own entry is `{ href: "/" }`, not a `NavLink`**, because a `NavLink` to `/` is current only at `/`.
- **`ThemeToggle` has its own `TooltipProvider`**, so the Shell needs none.
- **`@poc/ui`'s `globals.css` scans this package's source** for Tailwind classes.
