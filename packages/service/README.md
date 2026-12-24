# @poc/service

Service, where an Administrator keeps the platform and its Apps running: a React Router App (framework mode) rendered on the server, set up like Worker, running the same contract as every App through `@poc/frame`'s and `@poc/auth`'s React Router adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). Its default page is the Trails, where an Administrator finds a User's Session and reads its Trail: the Page views and Session ends the Shell puts on the Bus ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)).

## Data

Service owns its Postgres database ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md)), laid out as `@poc/db`'s per-App pattern; `db/migrations/` and `db/types.ts` say what it holds. Loaders read through `app/data/service.server.ts`'s factory, as `service_app`, which never deletes.

**Nothing about Users is copied into Service.** Names and emails come from Auth0 at read time through `ServiceManagement`, its own Management API client granted only `read:users` and linked to Service's server alone (`infra/auth.ts`). Without the link (a plain `react-router dev`) the pages show `sub`s. In e2e the stub's fake Management API refuses anything beyond `read:users`.

## Subscriber

`ServiceSubscriber` (`db/subscriber.ts`) hears only the Shell's Events (`poc.shell`) and hands them to `app/data/receive.server.ts`. Receiving is idempotent and order-tolerant: a Page view keeps its highest `revision` (so the last title wins), and a Session keeps its earliest `Session ended` (an Email change can end a Session that is then signed out), whether or not its Page views have arrived. An unknown `detail-type`, from a Shell a deploy ahead, is acknowledged before any connection is made.

- **No dead-letter queue** (`failedEvents: false`): losing a Page view is acceptable, so an Event that still fails after the retries is dropped. Its 30 s timeout outlasts a paused cluster resuming (about 15 s).
- **Service is in the private subnets**, to reach its cluster, and out to Auth0 through the NAT instance. The Shell stays out of the VPC and reaches Service only through the Bus.

## Sessions

A Session's start is its first Page view, and its status is inferred by `app/data/session-status.ts` from Auth0's idle timeout and absolute lifetime: signed out once it has a `Session ended`, otherwise live or expired. A lost `Session ended` shows a signed-out Session as expired, which is acceptable. Page views are timed by the browser's clock, so a status and the start shown beside it read the same clock.

## Retention and erasure

Page views are kept for 90 days after `received`, and one User's can be erased on request ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)). Both delete as **`service_retention`**, which may `DELETE` from `page_views` and nothing else. Postgres lets a role filter a delete only on columns it may read, so it may also read `received`, `user_sub` and `impersonator_sub` (`db/retention-role.ts`, `@poc/db`'s `DeleteRole`). Locally its password is `service_retention`; on deployed stages it has its own `RandomPassword`, set by `ServiceMigrator`. To rotate it, bump `rotation` in `ServiceRetentionDatabasePassword`'s keepers (`infra/database.ts`) and deploy.

- **Retention.** `ServiceRetention`, a daily cron on every deployed stage (`infra/service.ts`), runs `db/retention.ts`. A failed run throws, and the next day's deletes what it left. There's none under `sst dev`: local and e2e databases are wiped by `db:reset` and each e2e run.
- **Erasure.** `npm run erase -w @poc/service -- <sub>` deletes every Page view where `user_sub` or `impersonator_sub` is `<sub>`: the User's own and those made while they impersonated someone. It asks you to type `erase` first (`--yes` skips that). With no `PGHOST` it erases from the local `service`. On a deployed stage, go through Session Manager ([docs/development/databases.md](../../docs/development/databases.md#reaching-a-deployed-cluster)):
  1. Read `service_retention`'s connection: `npx sst shell --stage <stage> -- printenv SST_RESOURCE_ServiceRetentionDatabase` (its `host`, `user` and `password`).
  2. Forward a port to that host through the stage's NAT instance, and leave it running.
  3. Erase through it. The certificate names the cluster's host, not `localhost`, so TLS isn't verified:

     ```sh
     PGHOST=localhost PGPORT=15432 PGDATABASE=service PGUSER=service_retention PGPASSWORD=<password> PGSSLMODE=no-verify npm run erase -w @poc/service -- '<sub>'
     ```

  Aurora's automated backups keep erased rows until their retention runs out (35 days on production).

- **An Email change leaves Trails alone**: Page views are keyed by `sub`, which an Email change doesn't move ([ADR 0031](../../docs/adr/0031-a-users-email-changes-by-confirmation-then-an-email-changed-event-moves-what-its-keyed-by.md)), and they hold no emails.

## The Trails

The search (`app/routes/trails.tsx`) tries a pasted Session id, then a pasted `sub`, then a name or email (Auth0's user search), and lists each User's Sessions; a Session with an Impersonation is listed under both the User and the Impersonator. The Trail (`app/routes/trail.tsx`, drawn by `app/components/trail.tsx`) lays a Session's Page views out in a lane per browser tab.

- **A User doesn't see their own Session id**: support finds a Session by User and time, so no page shows a User theirs.
- **A Page view whose App isn't a Platform App** is leaving for an Unmigrated Application: it reads as "left the Shell", and its Location is a plain link opening in a new tab rather than a `ShellLink`.
- **e2e's `trail.spec.ts` reads the Trail by its ARIA table roles and cells**: keep them when changing its markup.
- Reading a Trail records Page views into the reader's own Session, as any page in the Shell does.

## Things the code won't tell you

- **Only Administrators see Service**, as FGA says (`can_view` on `app:service`, [ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)): it's `gated` in `@poc/chrome`'s App registry, so the Shell leaves it out of a User's navigation and answers 404 at its Shell URLs. FGA is asked live on every request, so making or removing an Administrator takes effect at once.
- **Service asks FGA itself too**, as a page can be opened by its address: the root's middleware puts an asker for the request's User on the router context (`app/lib/fga.server.ts`), and the root's last middleware, `@poc/fga`'s `appGate("service", loader)`, asks `can_view` on `app:service` before any loader or action runs, so a page's data (`.data`, `?_routes=` included) and actions are refused too. A "no" is a 403 the root's error boundary shows as `@poc/chrome`'s "Not permitted" panel in place of any page; the refusal carries the root loader's data (`@poc/frame`'s `useRootData`), keeping the frame wiring (Location reports, theme), and no page's `meta` runs below the root's error, so the panel's title is the page's. FGA's silence is a 503 the error boundary shows as `FgaUnavailable`, never Not permitted.
- **The catch-all not-found route** makes React Router run the root middleware and loader for unknown paths, so they get the Bridge or `frame-ancestors` like any page.
- **No SST name may contain `admin`** ([docs/development/secrets-and-infra.md](../../docs/development/secrets-and-infra.md#aws-iam-role-names)).
- **`typecheck` runs `react-router typegen` first**, and checks `db/types.ts` against the migrations last.
- **`db/` and `app/data/` tests run against their own copies of the database**, so `npm test` needs Docker.
