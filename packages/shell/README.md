# @poc/shell

The Shell: a React Router App (framework mode), rendered on the server, that draws the navigation and Shell header and frames every App at `/<slug>/*` ([ADR 0001](../../docs/adr/0001-compose-apps-with-cross-origin-iframes.md)). It signs in as its own Auth0 client (`@poc/auth`'s `shellAuth`), and talks to each framed App through `@poc/frame`'s contract. `infra/shell.ts` declares it.

The framing, sign-in and theme are in `@poc/frame`'s, `@poc/auth`'s and `@poc/chrome`'s READMEs and the ADRs. This README covers what lives only in the Shell: which Apps a User sees, and recording Page views and announcing Session ends, for Service's Trails ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)).

## Which Apps a User sees

FGA decides ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), asked as `getUser`'s User, so the Impersonated User during an Impersonation (`app/lib/fga.server.ts`). The root loader's `visibleApps` drives the sidebar (see `@poc/chrome`'s README). `app/routes/app-frame.tsx`'s loader answers 404 for a gated App the User may not view, at its Shell URLs and, through the Bridge, its Own URLs, as for an App that doesn't exist, and 503 when FGA doesn't answer.

- **The FGA middleware skips `/page-views`**, whose beacons may come with no User.
- **An Unmigrated Application's address comes from its link** ([ADR 0041](../../docs/adr/0041-unmigrated-applications-are-listed-as-links-that-leave-the-shell.md)): `app/lib/apps.server.ts`'s `unmigratedHrefs` resolves them, and the root loader passes them to the sidebar.

## Recording Page views

The Shell records every Page view in every App, keyed by the Session, from the Location reports it already receives, so the Shell–App contract doesn't change. Recording is best-effort: losing a Page view is acceptable, and nothing retries.

### The browser side

`app/lib/page-views.ts` holds the Shell document's one recorder, fed by `app/routes/app-frame.tsx`. Its rules, and the `via` it gives each Page view, are documented there; the ones that matter outside it:

- **One Page view per change of Location per frame.** A re-report of the same Location in the same frame is dropped; a new frame load always counts, even at the same Location. A reload inside the frame alone, landing at the same Location, can't be told apart from a re-report, and is dropped.
- **A changed title resends the same Page view** with its `revision` bumped, so the last title wins over the placeholder shown while data loads.
- **Leaving for an Unmigrated Application** is a Page view too, recorded from the click in the Shell's navigation and sent at once, since the page is going. Sign-in and sign-out aren't Page views.
- **A Bridged Shell records as the Shell does**: it's the Shell's own code on the Shell's origin.
- **`tab`** is kept in `sessionStorage`, so it survives a reload and each tab has its own.
- **Batches go by `sendBeacon`, as text** (so no preflight), falling back to `fetch` with `keepalive`. There's no retry and no `localStorage`.
- **It never breaks the page.** Everything that can throw is caught, and a failed Page view is lost with a console warning.
- **Isolation isn't recorded**: an Isolated App has no Shell, and the recorder lives only in the Shell, not in `@poc/frame` or `@poc/chrome`.

### The endpoint

`POST /page-views` (`app/lib/page-views.server.ts`) puts each Page view on the Bus as `Page viewed` (`@poc/events`). It always answers 204, so there's nothing to probe, and:

- **Takes only the Shell's own origin.** `Origin` must be `SHELL_URL`'s origin, so a cross-site POST carrying a signed-in User's cookies can't add Page views to their Session. That covers every sender: the Shell's pages and a Bridged Shell, framed from the Shell's origin. It's `SHELL_URL`, not the request's URL, because behind CloudFront the server doesn't see the public address; with no `SHELL_URL` nothing is taken. A missing `Origin` is refused. `Sec-Fetch-Site` would need no config, but browsers too old to send it would lose every Page view, where `Origin` is universal.
- **Takes the Session from its own**: `sid`, the User's and Impersonator's `sub`s, and `received` come from the server, never the browser. A request without a live Session is dropped.
- **Validates and caps each entry**, dropping malformed ones one by one, and **redacts credentials** (`token`, `code`, `state` and the like) in the Location's search and hash, so no Event or row holds them.
- **Has no outbox**, since the Shell has no database: a failed `PutEvents` is only logged.

### Signed out

The auth middleware sends a signed-out request to sign in, which a beacon can't follow. So `app/root.tsx` wraps it in `passSignedOutAt` for `/page-views` alone: a request the auth middleware would answer itself goes on to the endpoint with no Session, and is dropped with a 204. The maintenance middleware runs before it, so under the suite's Maintenance a beacon gets the 503 too.

## Session ended at sign-out

When a sign-out records the Session as ended, the Shell's server puts `Session ended` on the Bus, so Service shows the Session as signed out rather than expired: `app/lib/auth.server.ts` passes `@poc/events`' `announceSessionEnded` as `@poc/auth`'s `onSessionEnded`. It's best-effort: a failure is only logged, and the sign-out goes on to Auth0.

## Planned Maintenance

The root loader passes what's planned ([ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)) to `ShellLayout`, for the banners above the frame and the navigation's marks. The current App's banner waits while that App is under Maintenance, so it never shows beside its maintenance page. It doesn't run again while a User stays in one App, so `app/lib/planned-maintenance.ts` polls `GET /planned-maintenance` (`app/routes/planned-maintenance.ts`) every 5 minutes and when the tab is shown again, in the Shell and a Bridged Shell alike. The route goes through the root's middleware like a page, so under the suite's Maintenance it's a 503 and signed out a 401; on those, or any failure, the banners and marks stay as they were until the next poll. The poll covers Planned Maintenance only: the navigation's under-Maintenance marks follow the root loader.

## The Assistant

The Assistant lives in the Shell ([ADR 0040](../../docs/adr/0040-the-shell-keeps-conversations-in-dynamodb-keyed-by-the-auth0-user-id.md)), in `@poc/assistant`, whose README covers it, the Shell's part included.

## Things the code won't tell you

- **The Shell stays out of the VPC.** It reaches Service only through the Bus, which is public, so linking `bus` is all it needs.
- **`auth`, `page-views`, `planned-maintenance` and `assistant` are no App's slugs**: a static route outranks `:app/*`, so an App with one would be shadowed. `app/routes.ts`' `reservedSlugs` lists them, and a test checks `@poc/chrome`'s registry against it.
- **e2e covers the journey**: `packages/e2e/tests/trail.spec.ts` (Page views, a Bridge arrival, reaching a Trail) and `isolation.spec.ts` (nothing sent in Isolation).
