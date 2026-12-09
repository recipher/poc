# @poc/service

Service, where an Administrator keeps the platform and its Apps running: a React Router App (framework mode) rendered on the server, set up like Worker. It runs the same contract as every App, through `@poc/frame`'s and `@poc/auth`'s React Router adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). Its default page is the Trails, where an Administrator finds a User's Session and reads its Trail.

## Wiring

- `app/root.tsx`'s middleware is `isolationMiddleware()`, `auth.middleware`, `withUser`, then `frameMiddleware(frame)`: Isolation, then sign-in, then Service's data on the context, then framing, as in the other Apps.
- `app/routes.ts` has the Trails, its default page at both `/` and `/trails`, a layout route with the search on the left and, on the right, either "Pick a Session." (`trails-index.tsx`) or a Session's Trail, `/trails/:sid`, beside sign-in's `/auth/*` and a catch-all not-found route. The catch-all makes React Router run the root middleware and loader for unknown paths, so they get the Bridge or `frame-ancestors` like any page.
- It signs in as its own Auth0 client, linked as `ServiceAuth` (`infra/auth.ts`). Its hostname label is `service` and its dev port 5178 (`infra/domain.ts`). `npm run dev:isolated -w @poc/service` runs it in Isolation ([docs/development.md](../../docs/development.md)).

## Database

Service has its own Postgres database ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md)), set up as Worker's is (`@poc/db`'s README, [docs/development.md](../../docs/development.md#databases)), for the Trail: the Page views and Session ends the Shell puts on the Bus ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)).

- **`db/`** holds its migrations, which run on every deploy before the new server and subscriber ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), its generated `types.ts`, its seed (which adds nothing), its migrator, its subscriber and its retention job. Its first migration creates nothing; its second, the `page_views` table: one row per Page view at its highest `revision`, keyed by its browser-made `id`, with its `sid`, `user_sub`, `impersonator_sub` (or null), `app`, `location`, `title`, `via`, `tab`, `time` (the browser's clock) and `received` (the Shell server's), indexed by `sid` and `time`. Its third, `session_ends`: when each Session that sent `Session ended` ended, keyed by `sid`. Its fourth indexes `page_views`' `received`, for retention; its fifth, `user_sub` and `impersonator_sub`, for a User's Sessions and erasure.
- **Loaders read through `app/data/service.server.ts`'s factory**, `createServiceData(db, { now, management })`, which the root middleware sets on the router context as `serviceDataContext`, built on `app/lib/db.server.ts`'s `serviceDb()`, as `service_app`, and on [`ServiceManagement`](#servicemanagement). `trail(sid)` gives a Session's Page views in time order. `session(sid)` gives the Session: `started` (its first Page view's time), `lastViewed`, `ended` (from its `Session ended`, or null), the number of `pageViews` and its `status` at `now()` (see [Sessions](#sessions)), with its `userSub` and `impersonatorSub` (or null), or undefined for a Session with no Page views. `sessions(sub)` gives the same for each of a User's Sessions, newest first: those where they're the User and those where they're the Impersonator, so a Session with an Impersonation is listed under both. `searchUsers(text)` gives the first 10 Users whose name or email matches, through Auth0's user search, or none without a client or if the search failed (logged). `user(sub)` gives a User's name and email from the Management API, or undefined if there's no such User, no client, or the lookup failed (logged, but for a 404).
- Locally it's `service` in the shared Docker container, with the usual `db:*` scripts, and `service_e2e` for e2e. On deployed stages `infra/service.ts` declares `ServiceCluster`, `ServiceDatabase` and `ServiceMigrator` with `declareAppDatabase`.

## Subscriber

`ServiceSubscriber` (`db/subscriber.ts`, declared in `infra/service.ts`) hears the Shell's Events: its rule names only `poc.shell` (`shellSource` from `@poc/events`). It hands each known Event to `app/data/receive.server.ts`'s `receive`, as `service_app`, on one connection per container, made on the first known Event. `receive` upserts each `Page viewed` on its `id`, keeping the highest `revision`, so a duplicate or a stale revision arriving late changes nothing and the last title wins. It keeps each `Session ended`'s `at` against its `sid`, the earliest if one comes twice, as when an Email change ends a Session that is then signed out, and whether or not the Session's Page views have arrived yet. It logs and acknowledges anything else. A `detail-type` it doesn't know, from a Shell a deploy ahead, is acknowledged before any connection is made.

- **No dead-letter queue.** Losing a Page view is acceptable, so unlike every other subscriber it has no `ServiceFailedEvents` (`failedEvents: false`): an Event that still fails after the retries is dropped. Its 30 s timeout outlasts a paused cluster resuming in about 15 s.
- **In the private subnets.** On deployed stages Service's server and its subscriber join the stage's private network to reach the cluster, out to Auth0 through its NAT instance. The Shell stays out of the VPC: it reaches Service only through the Bus.
- In e2e, the stub routes `poc.shell` to Service's subscriber, forked with a `ServiceDatabase` link to `service_e2e` (`packages/e2e/stub/events.ts`).

## Sessions

A Session's start is the time of its first Page view, and its status is inferred ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)) by `app/data/session-status.ts`'s `sessionStatus`, which is safe in the browser too:

- **`signed-out`** once it has a `Session ended`, which the Shell's server sends at sign-out and Settings when an Email change ends the Session.
- **`live`**, without one, while its last Page view is under 3 days old (`idleTimeout`, Auth0's idle timeout) and its first under 7 days old (`absoluteLifetime`, Auth0's absolute lifetime).
- **`expired`** otherwise. A lost `Session ended` shows a signed-out Session as expired, which is acceptable.

Page views are timed by the browser's clock, so a status is read against the same clock as the start shown beside it.

## Retention and erasure

Page views are kept for 90 days after `received`, and one User's can be erased on request ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). Both delete as **`service_retention`**, since `service_app` never deletes. It may `DELETE` from `page_views` and nothing else: Postgres lets a role filter a delete only on columns it may read, so it may also read `received`, `user_sub` and `impersonator_sub`, and no other column or table (`db/retention-role.ts`, `@poc/db`'s `DeleteRole`). Every path that migrates sets its grants after the migrations: locally its password is `service_retention`; on deployed stages `ServiceRetentionDatabase` has its own `RandomPassword`, which `ServiceMigrator` links and sets, as it does `service_app`'s. To rotate it, bump `rotation` in `ServiceRetentionDatabasePassword`'s keepers (`infra/database.ts`) and deploy.

- **Retention.** `ServiceRetention`, a daily `CronV2` in the private subnets on every deployed stage (`infra/service.ts`), runs `db/retention.ts`'s `handler`, which deletes every Page view received more than 90 days before it runs, and logs how many. A failed run throws, and the next day's deletes what it left. There's none under `sst dev`: local and e2e databases are wiped as ever, by `db:reset` and each e2e run.
- **Erasure.** `npm run erase -w @poc/service -- <sub>` deletes every Page view where `user_sub` or `impersonator_sub` is `<sub>` (`erasePageViews` in `db/retention.ts`), so it takes the User's Page views and those made while they impersonated someone. It asks you to type `erase` first (`-- <sub> --yes` doesn't), then says how many it deleted. With no `PG*` variables it erases from the local `service`, as `service_retention`. On a deployed stage, go through Session Manager ([docs/development.md](../../docs/development.md#reaching-a-deployed-cluster)):
  1. Read `service_retention`'s connection: `npx sst shell --stage <stage> -- printenv SST_RESOURCE_ServiceRetentionDatabase` (its `host`, `user` and `password`).
  2. Forward a port to that host through the stage's NAT instance, and leave it running.
  3. Erase through it. The certificate names the cluster's host, not `localhost`, so TLS isn't verified:

     ```sh
     PGHOST=localhost PGPORT=15432 PGDATABASE=service PGUSER=service_retention PGPASSWORD=<password> PGSSLMODE=no-verify npm run erase -w @poc/service -- '<sub>'
     ```

  Aurora's automated backups keep erased rows until their retention runs out (35 days on production).

- **An Email change leaves Trails alone**: Page views are keyed by `sub`, which an Email change doesn't move ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)), and they hold no emails.

## Finding a Session

`app/routes/trails.tsx`, Service's default page at `/` and `/trails` (in the Shell, `/service` and `/service/trails`), is the left-hand side of Variant B: an 18rem column beside the Trail. The search is `?q=`, kept on every Session's link, so the list stays beside the Trail picked. Its loader, like the Trail's, answers 404 to anyone but an Administrator. It tries what was typed, in turn:

1. **A pasted Session id**, if Service has Page views with that `sid`: it redirects to `/trails/<sid>`, keeping `?q=`, and lists the Session's User's Sessions.
2. **A pasted `sub`**, if Service has Page views by that User or Impersonator: that User's Sessions, without asking Auth0.
3. **A name or email**: Auth0's user search through `ServiceManagement` (`searchUsers`), the first 10 Users, each with their Sessions.

Each User found is a region named for them (looked up by `sub` if pasted, or the `sub` without a name), listing their Sessions newest first, each a link reading its start (UTC, by the browser's clock), its number of Page views and its status (Live, Signed out or Expired), and, for a Session with an Impersonation, "Impersonated by" the Impersonator under the User, or "Impersonating" the User under the Impersonator. Nothing matching says "No Users match", and a User with no Page views "No Sessions.".

**A User doesn't see their own Session id** (#332): support finds a Session by User and time, so no page shows a User theirs. Only Administrators reach Service, to read others'.

## The Trail

`app/routes/trail.tsx`, at `/trails/:sid` (in the Shell, `/service/trails/<sid>`), is a Session's Trail, the right-hand side of Variant B of the prototype on `prototype/trail-page` (#330), inside the Trails' layout ([Finding a Session](#finding-a-session)). The root's App gate keeps anyone FGA says may not view Service, which only Administrators may, from its loader, as from every other. The route only loads; `app/components/trail.tsx`'s `Trail` draws it, with its pure parts in `app/lib/trail.ts`. Times are UTC, by the browser's clock.

- **The header**, a region named "Session", names the User, looked up by their `sub` (the Session's first Page view's) through `ServiceManagement`, or shows the `sub` if the lookup gives nothing. Below are the Session id, start to end and how it ended: live (to "now"), signed out (to its `Session ended`) or expired (to its last Page view). A Session with an Impersonation, one whose Page views have an Impersonator, has a badge, "Impersonated by" and the Impersonator's name, looked up the same way.
- **The lanes** are a CSS grid with ARIA table roles (`table` "Trail"): a `columnheader` row of "Time (UTC)" then a lane per browser tab, Tab 1, Tab 2 in order of first use (`lanes`). Each Page view is a `row`, in time order, of its time `cell` and a card in its own tab's lane, a `group` named for the lane, holding its App, `via` (labelled: Opened, Own URL, Navigation, Link, Back/forward, In App), title and Location `cell`s, in that order. e2e's `trail.spec.ts` reads rows by those cells.
- **The Location** is a `ShellLink` to it in its App, so following it moves the Administrator's Shell there (disabled in Isolation).
- **Leaving for an Unmigrated Application** is any Page view whose App isn't a Platform App (`findApp` knows no such slug): its App reads as the Unmigrated Application's label, by `@poc/chrome/apps`' `findUnmigrated` (or the slug, for one no longer listed) and "left the Shell", its title is that label, its `via` `navigation`, and its Location, the Unmigrated Application's absolute address, is a plain link opening in a new tab.
- **A gap** of 10 minutes or more (`gapMinutes`) between two Page views, in any tabs, is a `row` with no cells across every lane, reading "31 min gap".

Reading a Trail records Page views into the reader's own Session, as any page in the Shell does.

## `ServiceManagement`

Service has its own machine-to-machine client for Auth0's Management API, `ServiceManagement`, on the model of Settings' `SettingsManagement`: granted only `read:users`, on the tenant's canonical domain, and linked to Service's server alone (`infra/auth.ts`'s `declareServiceManagement`, linked in `infra/service.ts`). It searches Users by name or email, and looks each `sub` up by id for a name; nothing about Users is copied into Service ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). `app/lib/management-client.server.ts` is the client over plain `fetch` (`searchUsers`, with Access's Lucene `searchQuery`, and `getUser`), each refusal a `ManagementError`; `app/lib/management.server.ts` builds it from the link, and is undefined without one, as under a plain `react-router dev`, when the Trail shows `sub`s. In e2e, Service's servers get the link at the stub's fake Management API, which gives the client a token with only `read:users` and refuses anything else with a 403.

## Things the code won't tell you

- **Only Administrators see Service**, as FGA says (`can_view` on `app:service`, ADR 0036): it's `gated` in `@poc/chrome`'s App registry, so the Shell leaves it out of a User's navigation and answers 404 at its Shell URLs. It's asked live on every request, so making or removing an Administrator takes effect at once.
- **Service asks FGA itself too**, as a page can be opened by its address: the root's middleware puts an asker for the request's User on the router context as `fgaContext` (`app/lib/fga.server.ts`'s `fga`, `@poc/fga/react-router.server`), and the root's last middleware, `@poc/fga`'s `appGate("service", loader)`, asks `can_view` on `app:service` before any loader or action runs, so a page's data (`.data`, `?_routes=` included) and actions are refused too. A "no" is a 403 the root's error boundary shows as `@poc/chrome`'s "Not permitted" panel in place of any page. FGA's silence is a 503 the error boundary shows as `@poc/chrome`'s `FgaUnavailable`, with Try again, never Not permitted. The refusal carries the root loader's data, read with `@poc/frame`'s `useRootData`, so the frame wiring still works and the Location reports and the theme with it; no page's `meta` runs below the root's error, so the panel's title is the page's.
- **No SST name may contain `admin`**: SST names IAM roles after components, and the AWS accounts deny those names (`infra/access.ts`).
- **`typecheck` runs `react-router typegen` first**, and checks `db/types.ts` against the migrations last.
- **Unit tests cover the root and its pages**, as Worker's do: `app/root.test.tsx` renders the root route around the page for an Administrator and for anyone else, and while FGA is unavailable, with `@poc/fga/testing`'s `fakeAsker` as `fgaContext`, `app/routes/trails.test.tsx` finding a Session: by name, email, pasted `sub` and pasted Session id, the list's order and labels, and Sessions with an Impersonation under both Users; and `app/routes/trail.test.tsx` the Trail: its header, lanes, gap markers, the Impersonation badge and "left the Shell" rows, over a fake of Service's data. `app/data/receive.test.ts` covers keeping Page views and Session ends and reading a Trail, a Session and a User's Sessions, against the database, and looking a User up and searching through a fake Management API, `app/lib/management-client.server.test.ts` the search's query, and `app/data/session-status.test.ts` the status, at both edges. `db/`'s tests cover the migrator, `service_app`'s and `service_retention`'s roles, retention and erasure, and the subscriber, each against its own copy of the database, so `npm test` needs Docker. The adapters' are in `@poc/frame` and `@poc/auth`, and e2e covers the rest.
