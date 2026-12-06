# @poc/chrome

The navigation and header around a page, shared so an Isolated App can draw the Shell's ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)). Everything takes plain props: chrome never works out the current App from the router. The Shell's `ShellLayout` does that from its route.

`apps` is the registry of Apps, with each App's optional `role` and `canSee(app, roles)`. An App with `placement: "footer"` (Service) is pinned to the bottom of the sidebar, still inside the one "Apps" navigation. An App with `separated: true` (Access) has a line between it and the entries above it.

`components/not-permitted`'s `NotPermitted` is what an App only Administrators can use shows a User who isn't one, in place of any page, when their Session for the App and the Shell's disagree. It takes the App's label.

## The user menu and Impersonation

`AppLayout` and `AppHeader` take `impersonation` (ADR 0015), as `@poc/auth`'s `getImpersonation` hands it on; the Shell's `ShellLayout` passes it through from its root loader, and an Isolated App's root passes it to `isolationData`, whence `ChromeInIsolation` and `IsolatedLayout` pass it on, so its header offers the same menu, dialog and "Switch back", posting to the App's own routes. With `offered`, the menu and the small-screen sheet add "Sign in as…", which opens `components/impersonation`'s `SignInAsDialog`: it fetches `GET /auth/impersonation` each time it opens, and choosing a User submits the start form. With an `impersonator`, `user` is the Impersonated User: the trigger reads "Alice signed in as Bob", the menu shows Bob's email, and its only action is "Switch back to Alice". There's no sign-out form then.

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
