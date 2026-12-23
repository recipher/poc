# Track

Track is the fourth **External App**: a React Router App the Shell frames at `/track`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)), as [Holidays](../holidays/README.md), [Entities](../entities/README.md) and [Time](../time/README.md) are. It's where each **Live** **Schedule** Entities plans is tracked as a **Pay run**, its **Milestones** moved through their **Milestone states** ([the glossary](../../docs/glossary/track.md)). Its Users are exactly Entities': an **Administrator**, an **Account Owner** and a **Payroll manager**, but not a **Worker** ([ADR 0065](../../docs/adr/0065-an-app-can-share-another-apps-viewers-through-a-fixed-tuple.md)). It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks.

**Two Sections**, the same for every role, under the App header "Track" with no action ([ADR 0096](../../docs/adr/0096-every-app-opens-with-an-app-header-matching-its-status-page.md)):

- **Pay runs**, at `/pay-runs`, Track's landing page: `/` opens it, keeping any search.
- **Pay groups**, at `/pay-groups`.

So far each says "No pay runs to track yet.": nothing reaches Track yet. It hears no Events, announces none, offers no Tools and sends no Notifications, though its Admission lists it with `tools`, as an App that serves none offers none.

What every External App shares, its setup, running it, its database, its checks and its vendored `@poc/*`, is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Track's own.

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with `track` as its slug: its own SST app, `poc-track`, its deploy client, `poc-track-deploy`, and its FGA client, `track`, whose secrets are `FgaTrackClientId` and `FgaTrackClientSecret`. Its dev port is 5184.

The AWS resources a deploy creates are Track's server (the `Track` site's Lambda and its assets, in the platform's private subnets), its database (`TrackSecurityGroup`, `TrackCluster`, its database `trackdb`, `TrackMigrator` and its invocation, `TrackMigration`: [On deployed stages](../../docs/external-apps.md#on-deployed-stages)) and, on `qa`, its certificate, DNS record and CloudFront distribution. In Auth0 it creates Track's client, its credentials and its enablement on the database connection. It has no subscriber, outbox or sweep yet, so its row in the platform's `infra/writers.ts` is empty.

**The gate.** The root's last middleware, the vendored `appGate`, checks `can_view` on `app:track`, asked through Track's own read-only client, `TrackFga` (`app/lib/fga.server.ts`). The platform's model gives `app:track` the viewers of `app:entities` through one fixed tuple, `app:track#viewers_of@app:entities`, beside `app:track#platform@platform:poc`, so whoever may use Entities may use Track. There's no `tool_user` tuple, so `can_use_tools` on `app:track` is `can_view`. Anyone else sees Not permitted with "You don't have access to this in Track.", and when FGA doesn't answer, Track answers 503 with "Track couldn't check your access" and Try again, never a refusal. `/auth/*` goes through without asking.

## Running it

[Shell mode](../../docs/external-apps.md#shell-mode) and [Isolation](../../docs/external-apps.md#isolation) run as for every External App (`npm run dev:isolated`, at `http://track.poc.localhost:5184`). Who may use Track is then whoever may use Entities in FGA's `dev` store.

## Per stage

Every step is by hand: nothing deploys for you. On `qa` and production, first make Track's own clients, `poc-track-deploy` in the stage's Auth0 tenant ([The deploy client](../../docs/external-apps.md#the-deploy-client)) and the `track` client in the stage's Auth0 FGA store ([FGA](../../docs/external-apps.md#fga)), and set their five secrets for the stage. Then deploy the platform, from a commit with Track's Admission, which writes its fixed tuples, then Track. **Removing a stage** goes the other way: remove Track's stage before the platform's, since its cluster sits in the platform's subnets.

## The database

Track's database is laid out as [every External App's](../../docs/external-apps.md#the-database), and so far holds no table: no migration has run, and its seed (`db/seed.ts`) writes nothing. Track connects as `track_app`, which reads, inserts and updates what later migrations create, but never deletes or creates a table (`db/roles.test.ts`).

## Maintenance

Track honours Maintenance [as every External App does](../../docs/external-apps.md#maintenance): its server shows the maintenance page. It has no background writer to pause yet.

## Checks

Run [every External App's checks](../../docs/external-apps.md#checks) from `external/track/`. A route test renders Track's pages through `app/test/render.tsx`'s `renderAt`, with what FGA grants the User.

### e2e

Track's suite runs as [every External App's](../../docs/external-apps.md#e2e) does. Run it one run per machine: `npm run e2e` (`e2e/run.ts`) takes the lock the platform's `npm run e2e` takes, `poc-e2e.lock` in the OS's temp directory, and stops at once, saying whose run holds it, while another run does. Arguments after `--` go to Playwright.

- **Its servers**: the stub at `https://localhost:5387`, and Track at `http://track.poc.localhost:5386`.
- **Its database** is `track_e2e`, in the local container beside Track's dev one, which the global setup (`e2e/global-setup.ts`, running `e2e/database.ts`) drops, creates, migrates and seeds on every run. Playwright hands it to Track as `TrackDatabase` (`e2eConnection`).
- **Its FGA store** is `track-e2e`, in the local OpenFGA beside the platform's and the other External Apps'. `npm run e2e` runs `e2e/fga.ts` first, which makes it up to date with the platform's model and fixed tuples, empties it and seeds it with alice its only Administrator, then writes paula's tuples as Account's drain would, then writes its ids to git-ignored `e2e/.fga.json`. Run the suite through `npm run e2e`: Playwright alone fails without that file.
- **Its Users** (`users` in `e2e/config.ts`): `alice`, an Administrator, signs in by default; `paula`, a Payroll manager of Acme Construction, who views Entities and so Track; and `will`, with no tuples, as a Worker has none here, who is refused.
- **Its spec**, `e2e/tests/sign-in.spec.ts`: alice signs in, lands on Pay runs with Track in the Isolated sidebar, and signs out; paula sees Pay runs; will sees Not permitted.
