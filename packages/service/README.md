# @poc/service

Service, where an Administrator keeps the platform and its Apps running: a React Router App (framework mode) rendered on the server, set up like Worker. It runs the same contract as every App, through `@poc/frame`'s and `@poc/auth`'s React Router adapters ([ADR 0009](../../docs/adr/0009-the-shell-app-contract-has-a-framework-neutral-core.md)). For now it shows only a "Service" heading.

## Wiring

- `app/root.tsx`'s middleware is `isolationMiddleware()`, `auth.middleware`, `withUser`, then `frameMiddleware(frame)`: Isolation, then sign-in, then Service's data on the context, then framing, as in the other Apps.
- `app/routes.ts` has the one page, `/`, beside sign-in's `/auth/*` and a catch-all not-found route. The catch-all makes React Router run the root middleware and loader for unknown paths, so they get the Bridge or `frame-ancestors` like any page.
- It signs in as its own Auth0 client, linked as `ServiceAuth` (`infra/auth.ts`). Its hostname label is `service` and its dev port 5178 (`infra/domain.ts`). `npm run dev:isolated -w @poc/service` runs it in Isolation ([docs/development.md](../../docs/development.md)).

## Database

Service has its own Postgres database ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md)), set up as Worker's is (`@poc/db`'s README, [docs/development.md](../../docs/development.md#databases)), for the Trail: the Page views and Session ends the Shell puts on the Bus ([ADR 0037](../../docs/adr/0037-page-views-travel-from-the-shells-server-over-the-bus-to-service-best-effort-without-an-outbox.md)).

- **`db/`** holds its migrations, which run on every deploy before the new server and subscriber ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)), its generated `types.ts`, its seed (which adds nothing), its migrator and its subscriber. Its first migration creates nothing: the Page view table comes in its own.
- **Loaders read through `app/data/service.server.ts`'s factory**, `createServiceData(db)`, which the root middleware sets on the router context as `serviceDataContext`, built on `app/lib/db.server.ts`'s `serviceDb()`, as `service_app`. It has no reads yet.
- Locally it's `service` in the shared Docker container, with the usual `db:*` scripts, and `service_e2e` for e2e. On deployed stages `infra/service.ts` declares `ServiceCluster`, `ServiceDatabase` and `ServiceMigrator` with `declareAppDatabase`.

## Subscriber

`ServiceSubscriber` (`db/subscriber.ts`, declared in `infra/service.ts`) hears the Shell's Events: its rule names only `poc.shell` (`shellSource` from `@poc/events`). It hands each known Event to `app/data/receive.server.ts`'s `receive`, as `service_app`, on one connection per container, made on the first known Event. The Shell announces nothing yet, and `receive` keeps nothing, so it logs and acknowledges whatever arrives.

- **No dead-letter queue.** Losing a Page view is acceptable, so unlike every other subscriber it has no `ServiceFailedEvents` (`failedEvents: false`): an Event that still fails after the retries is dropped. Its 30 s timeout outlasts a paused cluster resuming in about 15 s.
- **In the private subnets.** On deployed stages Service's server and its subscriber join the stage's private network to reach the cluster, out to Auth0 through its NAT instance. The Shell stays out of the VPC: it reaches Service only through the Bus.
- In e2e, the stub routes `poc.shell` to Service's subscriber, forked with a `ServiceDatabase` link to `service_e2e` (`packages/e2e/stub/events.ts`).

## Things the code won't tell you

- **Only Administrators see Service**, through its `role: "administrator"` in `@poc/chrome`'s App registry: the Shell leaves it out of a User's navigation and answers 404 at its Shell URLs. Granting or removing the role takes effect at each package's next sign-in (ADR 0004).
- **Service checks the role itself too**, as its Session and the Shell's can disagree: the root loader asks `canSee` on Service's registry entry, and the root renders `@poc/chrome`'s "Not permitted" panel in place of any page for a User who isn't an Administrator. It keeps the frame wiring, so the Location reports and the theme still work, and leaves out `<Meta />`, so the panel's title is the page's.
- **No SST name may contain `admin`**: SST names IAM roles after components, and the AWS accounts deny those names (`infra/access.ts`).
- **`typecheck` runs `react-router typegen` first**, and checks `db/types.ts` against the migrations last.
- **Unit tests cover the root and its pages**, as Worker's do: `app/root.test.tsx` renders the root route around the page for an Administrator and for anyone else. `db/`'s tests cover the migrator, `service_app`'s role and the subscriber, each against its own copy of the database, so `npm test` needs Docker. The adapters' are in `@poc/frame` and `@poc/auth`, and e2e covers the rest.
