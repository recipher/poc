# @poc/chrome

The navigation and Shell header around a page, shared so an Isolated App can draw the Shell’s ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)). Everything takes plain props: chrome never works out the current App from the router. The Shell’s `ShellLayout` does that from its route.

`apps.ts` is the registry of Apps and Unmigrated Applications, which the Shell, the Inbox and each App’s frame options all read. An App with `placement: "header"` (the Inbox, Settings) has no sidebar entry: while it’s current the sidebar selects nothing. An Unmigrated Application ([ADR 0041](../../docs/adr/0041-unmigrated-applications-are-listed-as-links-that-leave-the-shell.md)) holds no address, since it differs per stage: the Shell passes the sidebar one, and without one its entry is inert. An App with `tools: true` offers the Assistant Tools ([ADR 0092](../../docs/adr/0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md)): `toolApps` lists them, and that line is the only switch.

`record-pages.ts` lists the record pages one App links to in another ([ADR 0095](../../docs/adr/0095-the-record-pages-apps-link-to-in-each-other-are-listed-in-poc-chrome-beside-apps.md)): each helper returns an `AppPage` to spread into a `ShellLink`, and `pageLink` turns one into a Shell path for a Tool. An App links to another’s page only through it. The App that serves a page owns its entry, and a test beside its `routes.ts` checks the entry still reaches the route.

**FGA decides which Apps a User sees** ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)). A `gated` App or Unmigrated Application is shown only to a User FGA says may view it; Home, the Inbox and Settings aren’t gated, and nor is an Unmigrated Application without `gated`. The sidebar, the Inbox’s folders and Settings’ Notification rows all filter on `isVisible`, against the `VisibleApps` `@poc/fga` gives. While FGA is unavailable the sidebar shows only the ungated entries, with a retry prompt (reloading the page by default).

A gated App shows `NotPermitted`, in place of any page, to a User FGA says may not view it, and `FgaUnavailable` when FGA didn’t answer, never Not permitted. A React Router App’s error boundary shows the right one for its gate’s 403 or 503 through `GateRefusal`.

## The maintenance page

`maintenance.ts` ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)) returns a whole HTML document as a string, not a component: `@poc/auth`’s middleware answers with it before sign-in, so it needs no User and links no stylesheet. Given `local`, it notes that `POC_MAINTENANCE` on the server shut the App, so `npm run maintenance` can’t reopen it. The sidebar marks each App in `maintenance` with a wrench, still leading to it; never an Unmigrated Application.

- **Its look is inlined from `status-page.ts`**, which the error pages and [the loading page](#the-loading-page) share so they can’t drift apart: light and dark tokens are checked against `@poc/ui`’s `globals.css` in a test, and every rule sits under `.status-page` so it can be injected into an App’s page without restyling anything around it (`.dark` and `.framed` still apply from `<html>`). The theme comes from `themeScript`.
- **Its times are UTC `<time datetime>`s** until its script shows them in the browser’s time zone, since the server knows no User’s. It writes them as `@poc/ui`’s moments, and names the zone both times. Without JavaScript the page still reads right; the server fills the progress bar as of the request.
- **Its script keeps the progress bar and countdown current each second, and checks each minute** with a `HEAD` of the page’s own URL (`maintenanceStep` answers it 503 too), reloading once the answer isn’t a server error. It doesn’t follow redirects (`redirect: "manual"`): an App that’s back redirects a signed-out check to Auth0, whose missing CORS headers would fail it, so the redirect itself counts as back, and the reload goes through sign-in.
- **Framed by the Shell it lays itself out for the frame**: a head script marks `<html>` `framed` before paint, which hides the page’s top bar, aligns it with an App’s header, and, for an App, notes that the rest of Pock is still open.
- **The only Content-Security-Policy its responses get is `frame-ancestors`**, which doesn’t govern scripts. One that does (`script-src`) would need to allow its inline scripts by hash, `themeScript` included.

## Planned Maintenance

`components/planned-maintenance-banner` ([ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)) draws non-dismissible banners for suite-wide and App announcements (sharing `planned-maintenance.ts`’s types with `@poc/auth`), needing no User.

- **Hydration matches before the banner ticks**: the server counts down as of the render time, which the browser’s first render repeats before counting from its own clock each minute. Its times are `@poc/ui`’s `Moment`s.
- **Sidebar precedence**: the sidebar marks each App in `planned` with a clock unless it’s under Maintenance too, when the wrench takes precedence; the Shell passes only Apps with their own announcement, never every App for the suite’s.
- **Shell vs Isolation**: in Shell mode the Shell draws the banners; in Isolation `IsolatedLayout` draws the suite’s and its own from `isolationData`’s `planned`, rendered once on the server and never polled, since `POC_MAINTENANCE` is fixed for the process.

## The error pages

`components/status-page`‘s `StatusPage` draws a whole-page error as a status page in the maintenance page’s look. Its JSDoc says what it takes and which pill each error gets; the reasons live here.

- **It draws the same markup as the maintenance page**, `status-page.ts`‘s strings through `dangerouslySetInnerHTML`, rather than JSX that copies it, so the frame and heading can’t drift apart (a test pins the two together). “Try again” gets its click handler on the root, which outlives the markup.
- **Its heading’s accessible name is only the App’s**, where the maintenance page’s says “is under Maintenance”: the sentence below says what went wrong.
- **It owns the mapping from error to pill**, so every boundary agrees. It duck-types an error response’s `status` and `statusText`, so it imports nothing from `react-router` and a Next App can use it.
- **`topBar` is only for a whole document** (the Shell’s root boundary, a Next App’s global error page). An App’s boundary leaves it off and keeps its Isolation wrapper, since the Shell’s chrome or the Isolation chrome is already around it.
- **`dev` shows a thrown `Error`‘s stack**, which chrome can’t tell for itself: a Vite App passes `import.meta.env.DEV`.
- **It’s `"use client"`**, for Try again’s handler, so a Next server component can still render it, given a serialisable `error`.

## The App header

`components/app-header`’s `AppHeader` is what every App opens with, inside the frame below the Shell header ([ADR 0096](../../docs/adr/0096-every-app-opens-with-an-app-header-matching-its-status-page.md)): the App’s label as the page’s only `h1`, at most one action beside it, then its Sections, closed by a full-width line. Its JSDoc says what it takes.

- **Its heading shares `status-page.ts`’s typography and padding**, so the loaded App’s heading sits where its loading and error pages put theirs. A test compares the two in jsdom, and `packages/e2e`’s `app-header.spec.ts` in a browser.
- **The framed status page draws the same bottom line** under its heading row, so the line doesn’t pop in as the App loads. The Maintenance page and the whole-document error page, with the top bar, keep their heading in the column.
- **Sections are top-level only**: one Section, or none, draws no nav. The action sits beside the heading, lined up above a list column’s right edge, and the Sections start above the App’s second column. Second-level tabs stay in the page, below the line.
- **The App’s list columns start at the line**: an App drops its column’s heading and button, keeps the column’s region labelled, and lets its divider run from the line down.

## Toasts

`components/toasts`’s `Toasts` is where every App shows its toasts, once in its root: `@poc/ui`’s `Toaster` in the theme `<html>` shows. It’s here and not in `@poc/ui`, which doesn’t depend on chrome, because it reads `useTheme`.

## The loading page

`components/loading-page`’s `LoadingPage` is what the Shell shows while it replaces an App’s frame: the status page’s heading with a “Loading” pill. It draws `status-page.ts`’s strings as the error pages do, in the framed layout, so a load that ends in an App’s error page changes only the pill and what’s below it. The heading is hidden from assistive technology, which hears “Loading `<App>`…” instead: the App’s own heading follows.

## The Notification bell

`components/notification-bell`‘s `NotificationBell` is the Shell header’s bell ([ADR 0020](../../docs/adr/0020-notifications-go-through-novu-cloud-in-the-eu.md)), drawn from props only: chrome never imports Novu or `@poc/notifications`. `ShellHeader` and `AppLayout` take it as `bell`.

- **Without `bell`** it’s an inert, disabled bell. That’s what an Isolated App’s Shell header shows, so Worker, Account and Access never hold Novu’s secret.
- **With `bell`**, `data-connected="true"` marks it live, which e2e waits for. Opening the sheet calls `onOpen`, so the owner can load the latest each time; the owner passes only Notifications that aren’t done, with `loadedAt`, which row times are shown as of.
- **Each row is an `<a>`**, so modified and middle clicks open a new tab as links do. A plain click (`@poc/frame/click`‘s `isPlainClick`) closes the sheet, and the handler may `preventDefault` to navigate itself, as the Shell does: in place, or in a Bridged Shell by a Navigation request to its Bridge.

## The Assistant’s button

`AssistantButton` toggles `@poc/assistant`‘s panel, which the Shell places. Without `assistant` it’s drawn but disabled, as the bell is: that’s what an Isolated App’s Shell header shows, so no App depends on `@poc/assistant`.

## The user menu and Impersonation

`AppLayout` and `ShellHeader` take `impersonation` ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)) as `@poc/auth`’s `getImpersonation` hands it on. An Isolated App passes it through `isolationData`, so its Shell header offers the same menu, dialog and “Switch back”, posting to the App’s own routes. While impersonating, the menu’s only action is “Switch back”, with no sign-out. Settings’ entry is inert where it has nowhere to go, as in another App’s Isolation.

- **The start, switch-back and sign-out forms sit in the Shell header** with `target="_top"`; the portaled menu, sheet and dialog reach them through `form`.
- **Switching back notes the top window’s address as it’s clicked**, since the Shell follows its App’s Location behind React’s back: `window.location.href`, unless `AppLayout` is given `topWindowUrl`. A Bridged Shell gives it, so it returns to the Own URL the Bridge shows rather than its own marked Shell URL.

## The theme script

Every package’s root `Layout` (the Shell and each App):

- puts `ThemeScript` in `<head>` before `<Meta />` and `<Links />` (and an App’s `<BridgeFallback />`);
- gives `<html>` `suppressHydrationWarning`.

The script sets `<html>`‘s `dark` class and `color-scheme` before anything paints. At the top level it follows system changes and rechecks on `visibilitychange`, so a tab catches up with a choice made in another. Framed, it applies the theme once and adds no listeners: the Shell’s `poc:theme` keeps the App in step (see `@poc/frame`).

## Things the code won’t tell you

- **`theme-script` imports no React**, so a React Server Component (Access’s root layout) can render `ThemeScript` and read the theme.
- **`not-permitted` uses no hooks and isn’t `"use client"`**, so Access’s server root layout can render it.
- **`isolation` holds no components**, so a server component can call `isolationData`. `components/isolated-layout` is `"use client"`, so a server layout can render `ChromeInIsolation`.
- **An Isolated App’s own entry is `{ href: "/" }`, not a `NavLink`**, because a `NavLink` to `/` is current only at `/`.
- **`AppLayout`‘s chain imports nothing from `react-router` at runtime**: a `to` link is drawn with the `Link` and `NavLink` its caller passes as `router` (the Shell does). So the Next.js Apps, whose links are all `href`s, don’t ship the router (about 11 KB gzipped). A `to` link without `router` throws.
- **`ThemeToggle` has its own `TooltipProvider`**, so the Shell needs none.
- **An App’s tests that render chrome import `jsdom.ts`** from their setup file, for the `matchMedia` jsdom lacks; without it the sidebar throws and an error boundary re-renders forever.
- **`@poc/ui`‘s `globals.css` scans this package’s source** for Tailwind classes.
