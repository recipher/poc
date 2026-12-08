# @poc/shell

The Shell: a React Router App (framework mode), rendered on the server, that draws the navigation and header and frames every App at `/<slug>/*` ([ADR 0001](../../docs/adr/0001-compose-apps-with-cross-origin-iframes.md)). It signs in as its own Auth0 client (`@poc/auth`'s `shellAuth`), and talks to each framed App through `@poc/frame`'s contract. `infra/shell.ts` declares it.

This README covers only recording Page views, so far. The framing, sign-in and theme are in `@poc/frame`'s, `@poc/auth`'s and `@poc/chrome`'s READMEs and the ADRs.

## Recording Page views

The Shell records every Page view in every App, keyed by the Session, for Service's Trails ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). It records them from the Location reports it already receives, so the Shell–App contract doesn't change. Recording is best-effort: losing a Page view is acceptable, and nothing retries.

### The browser side

- **`app/lib/page-views.ts`** holds the Shell document's one recorder, made on the first Location report. `app/routes/app-frame.tsx`'s `useFrameLocation` callback hands it each report, with the App's slug and a key for the frame (`location.key` and the fragment, which each Shell navigation replaces).
- A report at a new Location is a new Page view, with a random `id`, `revision` 1 and the browser's `time`. A re-report of the Location showing is dropped; one whose title alone changed resends the same Page view with its `revision` bumped, so the last title wins.
- **`via`**, for now: the document's first Page view is `open`, or `bridge` in a Bridged Shell, a new frame's first is `navigation`, and the rest in the same frame `app`.
- **`tab`** is a random id kept in the tab's `sessionStorage`, so it survives a reload and each tab has its own.
- **Sending.** It holds Page views in memory and sends them on `pagehide`, with `navigator.sendBeacon`, as text (so no preflight), to `POST /page-views` on the Shell's own server. What's lost before then is lost. A Bridged Shell is the Shell's own code on its own origin, so it does the same.
- Isolation isn't recorded: an Isolated App has no Shell.

### The endpoint

`app/routes/page-views.ts`, a resource route at `/page-views`, is `app/lib/page-views.server.ts`'s `pageViewsAction`, publishing with `app/lib/publisher.server.ts`'s `shellPublisher` to the linked `Bus`. It always answers 204, and:

- **Takes the Session from its own.** `sid` (`@poc/auth`'s `getSid`), the User's `sub` (the Impersonated User's, while impersonating) and the Impersonator's, and `received`, the server's clock. Anything the browser sends for them is ignored. A request without a live Session is dropped.
- **Drops malformed entries one by one**: an unknown App slug, a `via` outside the list, a Location over 2 KB (in UTF-8 bytes), a title over 512 characters, anything else that doesn't parse, and everything after the 50th entry. A body that isn't a list drops the lot.
- **Redacts credentials** in the Location's search and hash: the values of `token`, `code`, `state`, `access_token` and `id_token` (whatever their case) become `redacted`, so no Event or row holds them.
- **Puts each on the Bus as `Page viewed`** (`@poc/events`), 10 to a `PutEvents`, waiting for them all before it answers. A refused or failed `PutEvents` is only logged: there's no outbox, since the Shell has no database.

### Signed out

The auth middleware sends a signed-out request to sign in, which a beacon can't follow. So `app/root.tsx` wraps it in `passSignedOutAt("/page-views", auth.middleware)`: at that path alone, a request the auth middleware would answer itself (signed out, or the sign-out record unreadable) goes on to the endpoint with no Session in context, and is dropped with a 204. Signed in, and anywhere else, the auth middleware is unchanged.

## Session ended at sign-out

When a sign-out (`POST /auth/logout`) records the Session as ended, the Shell's server puts `Session ended` on the Bus for Service, to show the Session as signed out rather than expired (ADR 0037). `app/lib/auth.server.ts` passes `@poc/events`' `announceSessionEnded(shellPublisher)` as `@poc/auth`'s `onSessionEnded`. It's best-effort, as Page views are: a failure is only logged, and the sign-out goes on to Auth0 all the same. `@poc/auth`'s and `@poc/events`' unit tests cover it.

## Things the code won't tell you

- **The Shell stays out of the VPC.** It reaches Service only through the Bus, which is public, so linking `bus` is all it needs.
- **`/page-views` is no App's slug**, and a static route outranks `:app/*` anyway. An App added with that slug would be shadowed.
- **Tests.** `app/lib/page-views.server.test.ts` covers the endpoint and `passSignedOutAt`, `app/lib/page-views.test.ts` the recorder, and `packages/e2e/tests/trail.spec.ts` a Page view reaching a Trail.
