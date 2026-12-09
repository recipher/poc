# @poc/shell

The Shell: a React Router App (framework mode), rendered on the server, that draws the navigation and header and frames every App at `/<slug>/*` ([ADR 0001](../../docs/adr/0001-compose-apps-with-cross-origin-iframes.md)). It signs in as its own Auth0 client (`@poc/auth`'s `shellAuth`), and talks to each framed App through `@poc/frame`'s contract. `infra/shell.ts` declares it.

## Which Apps a User sees

FGA decides ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)). The root's middleware puts an asker for the request's User (`getUser`'s email, so the Impersonated User's during an Impersonation) on the router context as `@poc/fga/react-router.server`'s `fgaContext` (`app/lib/fga.server.ts`'s `fga`, over the `Fga` link), skipping a beacon of Page views, which may have no User. The root loader gives `visibleApps` (`visibleAppsOf(context)`), which `ShellLayout` hands `@poc/chrome`: the sidebar shows the gated Apps among them, and Home, Inbox and Settings always; while FGA is unavailable (`"unavailable"`), only those three, with a Try again that revalidates the root. `app/routes/app-frame.tsx`'s loader answers 404 for a gated App the User may not view (`mayView`, `can_view` on `app:<slug>`), at its Shell URLs and, through the Bridge, its Own URLs, as for an App that doesn't exist, and a 503 when FGA doesn't answer. Tests put `@poc/fga/testing`'s `fakeAsker` on the context as `fgaContext`.

This README otherwise covers only recording Page views, so far. The framing, sign-in and theme are in `@poc/frame`'s, `@poc/auth`'s and `@poc/chrome`'s READMEs and the ADRs.

## Recording Page views

The Shell records every Page view in every App, keyed by the Session, for Service's Trails ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). It records them from the Location reports it already receives, so the Shell–App contract doesn't change. Recording is best-effort: losing a Page view is acceptable, and nothing retries.

### The browser side

- **`app/lib/page-views.ts`** holds the Shell document's one recorder, made on the first Location report. `app/routes/app-frame.tsx`'s `useFrameLocation` callback hands it each report, with the App's slug, a key for the frame (`location.key` and the fragment, which each Shell navigation replaces) and how the Shell came to that frame.
- **Which reports count.** One Page view per change of Location per frame: a report at a new Location (a change of only the query or the hash included) is a new Page view, with a random `id`, `revision` 1 and the browser's `time`. A re-report of the Location showing in the same frame (the one the Shell asks for on each frame's first report, or an App's navigation to the same URL) is dropped.
- **A new frame load always counts**, even at the same Location: each Shell navigation's new frame (clicking the App already showing included), and a new Shell document (a reload, a return from sign-in), whose recorder starts afresh. A reload inside the frame alone, under the same Shell navigation, isn't told apart from a re-report, and is dropped if it lands at the same Location.
- **Titles.** A report whose title alone changed resends the same Page view with its `revision` bumped, so the last title wins over the placeholder shown while data loads.
- **`via`**: the document's first Page view is `open`, or `bridge` in a Bridged Shell. A new frame's first is `history` for Back or Forward (a `POP`), `link` for an App's Navigation request (`navigate` marks its history state), and `navigation` for any other Shell navigation (the sidebar, the header). The rest in the same frame are `app`, Back and Forward inside the App included, since the Shell's router never sees them.
- **Leaving for an Unmigrated Application** is a Page view too, recorded from the click on its entry in the Shell's navigation (`ShellLayout` hands it to `recordLeaving`): its slug as the App, its address (an absolute URL, outside the Shell) as the Location, its label as the title, and `via` `navigation`. It's sent at once, with the rest waiting, since the page is going. It doesn't end the frame's Page views, should a modified click open it in another tab. Sign-in and sign-out aren't Page views.
- **An arrival through an Own URL and the Bridge** is the Bridged Shell's first Page view, so `bridge`. Later ones in the Bridged Shell follow the same rules as the Shell's; leaving the Bridge for another App's Shell URL starts a new Shell document, whose first is `open`.
- **`tab`** is a random id kept in the tab's `sessionStorage`, so it survives a reload and each tab has its own. If storage refuses, the document gets an id of its own.
- **Sending.** Page views wait in memory, keyed by `id` so a revision replaces the one waiting, and go as one batch to `POST /page-views` on the Shell's own server: 5 s after the first starts waiting, at once whenever 20 are waiting, and on `pagehide` or `visibilitychange` to hidden. Each batch goes by `navigator.sendBeacon`, as text (so no preflight); if that refuses it, by `fetch` with `keepalive`. There's no retry and no `localStorage`: what's lost is lost. A Bridged Shell is the Shell's own code on its own origin, so it does the same.
- **It never breaks the page.** Everything that can throw (storage, sending, the recorder itself) is caught, and a Page view that fails is lost with a warning in the console.
- Isolation isn't recorded: an Isolated App has no Shell, and the recorder lives only in the Shell, not in `@poc/frame`'s App side or `@poc/chrome`.

### The endpoint

`app/routes/page-views.ts`, a resource route at `/page-views`, is `app/lib/page-views.server.ts`'s `pageViewsAction`, publishing with `app/lib/publisher.server.ts`'s `shellPublisher` to the linked `Bus`. It always answers 204, and:

- **Takes only the Shell's own origin.** A request's `Origin` must be `SHELL_URL`'s origin, so a cross-site POST carrying a signed-in User's cookies can't add Page views to their Session. That's every sender there is: the Shell's pages, and a Bridged Shell, which an App's Own URL frames from the Shell's origin, so its requests come from there too. No Shell page runs on an App's origin, so the Apps' URLs aren't allowed, and Isolation sends nothing. It's `SHELL_URL`, not the request's URL, because behind CloudFront the server doesn't see the public address; with no `SHELL_URL` (a deployed stage without a domain, which has no sign-in either) nothing is taken. A missing `Origin` is refused too: every browser sends one on a POST, `sendBeacon`'s and `fetch`'s included. `Sec-Fetch-Site: same-origin` would be as sound and needs no config, but browsers too old to send it would lose every Page view, where `Origin` is universal. A refused request is answered as a signed-out one is, 204 with nothing put on the Bus, and only a one-line warning logged, so there's nothing to probe.
- **Takes the Session from its own.** `sid` (`@poc/auth`'s `getSid`), the User's `sub` (the Impersonated User's, while impersonating) and the Impersonator's, and `received`, the server's clock. Anything the browser sends for them is ignored. A request without a live Session is dropped.
- **Takes an App's slug or an Unmigrated Application's** (`@poc/chrome/apps`' `findUnmigrated`), whose Location is its address.
- **Drops malformed entries one by one**: a slug that's neither, a `via` outside the list, a Location over 2 KB (in UTF-8 bytes), a title over 512 characters, anything else that doesn't parse, and everything after the 50th entry. A body that isn't a list drops the lot.
- **Redacts credentials** in the Location's search and hash: the values of `token`, `code`, `state`, `access_token` and `id_token` (whatever their case) become `redacted`, so no Event or row holds them.
- **Puts each on the Bus as `Page viewed`** (`@poc/events`), 10 to a `PutEvents`, waiting for them all before it answers. A refused or failed `PutEvents` is only logged: there's no outbox, since the Shell has no database.

### Signed out

The auth middleware sends a signed-out request to sign in, which a beacon can't follow. So `app/root.tsx` wraps it in `passSignedOutAt("/page-views", auth.middleware)`: at that path alone, a request the auth middleware would answer itself (signed out, or the sign-out record unreadable) goes on to the endpoint with no Session in context, and is dropped with a 204. Signed in, and anywhere else, the auth middleware is unchanged.

## Session ended at sign-out

When a sign-out (`POST /auth/logout`) records the Session as ended, the Shell's server puts `Session ended` on the Bus for Service, to show the Session as signed out rather than expired (ADR 0037). `app/lib/auth.server.ts` passes `@poc/events`' `announceSessionEnded(shellPublisher)` as `@poc/auth`'s `onSessionEnded`. It's best-effort, as Page views are: a failure is only logged, and the sign-out goes on to Auth0 all the same. `@poc/auth`'s and `@poc/events`' unit tests cover it.

## Things the code won't tell you

- **The Shell stays out of the VPC.** It reaches Service only through the Bus, which is public, so linking `bus` is all it needs.
- **`/page-views` is no App's slug**, and a static route outranks `:app/*` anyway. An App added with that slug would be shadowed.
- **Tests.** `app/lib/page-views.server.test.ts` covers the endpoint, its origin check and `passSignedOutAt`, `app/lib/page-views.test.ts` the recorder and its batches (with fake timers), `app/routes/app-frame.test.tsx` how the Shell came to each frame, `app/components/shell-layout.test.tsx` leaving for an Unmigrated Application (with one mocked in, as none exists yet, so this stays a unit test), `packages/e2e/tests/trail.spec.ts` Page views, a Bridge arrival and a journey reaching a Trail, and `packages/e2e/tests/isolation.spec.ts` nothing sent in Isolation.
