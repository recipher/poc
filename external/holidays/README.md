# Holidays

Holidays is the first **External App**: a React Router App the Shell frames at `/holidays`, built, checked and deployed on its own, as another team's App would be ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). Only Administrators use it. It lives outside the platform's npm workspaces, with its own `package.json`, lockfile and checks, and its own database ([below](#the-database)). So far an Administrator browses a Country's Holidays by year, adds, edits, Removes and restores Holidays by hand, and Syncs a year from HolidayAPI ([Pages](#pages), [Sync](#sync)). Each Country-year is announced on the platform's Bus from an outbox, for Entities' and Account's Copies of Holidays ([Announcing Country-years](#announcing-country-years)).

## Pages

Three columns, each a nested route that loads its own data: the Countries, a Country's Holidays for a year, and one Holiday (or Add). All three show from `lg` (the Countries about 15rem, the Holidays about 20rem, the Holiday the rest), the deepest two from `md`, and the deepest alone below that. A ← before a column's heading, on the same line, shown only while the column above is hidden, goes to the parent route. A Holiday's ← shows at every width, labelled with the Country and year ("United Kingdom 2026"). A not-found page keeps its ← above its heading. The Countries column's search and page (`q`, `page`, `size`, as Worker's list), the Region (`region=gb-sct`) and Show removed (`removed=1`) ride on every link, the ←s and Cancel included, but for a Country's, which drops the Region and keeps the open year.

| Route                       | Shows                                                                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                         | The Countries column: `@poc/ui`'s 249, searchable by name or alpha-2 code, paged; "Pick a Country" beside it from `md`                                  |
| `/countries/:country`       | Redirects to the current year (UTC)                                                                                                                     |
| `/countries/:country/:year` | The Holidays column: the Country with Add, the year and Region pickers, and the year's Holidays in date order; from `lg`, the year's calendar beside it |
| `…/holidays/new`            | Add, in place of the Holiday                                                                                                                            |
| `…/holidays/:id`            | The Holiday's header and badges, and its Details tab                                                                                                    |
| `…/holidays/:id/changes`    | Its Changes tab, `@poc/ui`'s `ChangesTab` over its History                                                                                              |
| `…/holidays/:id/edit`       | Edit, in place of the Holiday                                                                                                                           |
| `/sync`                     | The Sync page, in place of the second and third columns                                                                                                 |

- **The year picker** offers every year the Country has Holidays in, plus the current and next year (and the year shown). It says when the year was last Synced (its latest Sync that finished, with or without failed Countries), or that it hasn't been, linking to the year on the Sync page. **The Region picker**, for a Country with Regions, offers All Regions or one Region by name: one Region's view lists the nationwide Holidays and that Region's own. A Region that isn't the Country's lists them all. Each row shows its date, name and Regions abbreviated (`ENG, SCT`, named in a tooltip; up to three, then `+2`), with a plus for an Added Holiday or a pencil for a Corrected one, each with a tooltip. Removed and Dropped Holidays aren't listed, but for Show removed, which lists them struck through with their badge. Picking a year or Region, or toggling Show removed, closes the open Holiday.
- **The calendar** fills the third column from `lg` while no Holiday, Add or Edit is open (below `lg` the column stays empty), and opening one replaces it. It shows the year picked, all 12 months at once as small months, wrapping two to four across as the column allows and scrolling when they don't fit, with no month navigation, weeks from Monday, today marked and no days from other months. It's `@poc/ui`'s `Calendar` (`app/components/year-calendar.tsx`) over the Holidays the list shows, so it follows the Region picker and Show removed: it marks each day a listed Holiday falls on (never its Observed date) as a chip in the Schedules calendars' style: emerald for a Holiday of the whole Country, violet when the day's Holidays are all only of some Regions, and muted, dashed and struck through, when they're all Removed or Dropped. Weekends are greyed, and a key under the months says what each look means. Hovering or focusing a marked day shows a tooltip naming its Holidays. A day with one Holiday links to it; clicking a day with several (common across Regions) opens a popover listing them, each a link to its Holiday. Every link keeps the search, as a row does.
- **The highlight**: hovering or focusing a Holiday's row rings its day on the calendar, on top of its marking, and hovering or focusing a marked day highlights all its rows as hovering them does. It follows the Holiday's date, never its Observed date, stays while the pointer is in a day's popover, clears when the pointer or focus leaves, and scrolls nothing into view. The Country's year route holds the highlighted date.
- **URLs**: `:country` is the lowercase alpha-2 code: any other case redirects, for every page under it too. `:year` is four digits; anything else, or an unknown Country, shows the Country column's not-found under the Countries. A Holiday under the wrong Country or year redirects to its own, keeping the tab and search; an unknown one shows the Holiday column's not-found beside the year's Holidays.
- **Add**: Name (required, trimmed, at most 100 characters), Date (in the URL's year) and an optional Observed date (within 7 days of the date either side, in any year, saved as none when it's the date) and Regions, a searchable multi-select of the Country's Regions by name, none for nationwide. A Country whose Regions Sync doesn't know offers no Regions. Add starts with the Region being viewed. Every Region chosen must be one of the Country's. Each field has a line of help that an error replaces, checked as the Administrator leaves it, every field on Save (which sends nothing while one is wrong, and reads "Save (2 to fix)"), then live, with `@poc/ui`'s `FormField` and `useInlineChecks`. `app/lib/holiday-checks.ts` is the browser's copy of `holidayInput`, sharing its messages, and `holiday-checks.test.ts` checks they agree. The server stays the authority, and its errors show the same way, with no toast. A save goes to the new Holiday's page, toasting "Added Christmas Day"; an unexpected failure keeps the form with an error toast, as Worker's do (`toastSubmission` in `app/lib/submission-toast.ts`, which each form's `clientAction` calls: it says a save worked once the server action redirects, rather than by the page watching itself load, which a fast load or a slow device can skip).
- **Edit** shares Add's form and validation. A save that changes nothing writes nothing and leaves no Change, but still goes to the Holiday's page saying "Saved Christmas Day". Editing a Synced Holiday makes it Corrected, so Sync leaves it alone; until it is, a note above Save says so. A Removed or Dropped Holiday is read-only: its Edit URL shows its page, and an Edit saved after someone else Removed it goes there too, toasting "Couldn't save Christmas Day: it was removed by someone else" (or "…: Sync dropped it"). Otherwise the last write wins.
- **Remove** confirms ("Remove Christmas Day?"; a Synced Holiday's dialog adds that Sync won't bring it back), posts `intent=remove` to the Holiday's page and toasts "Removed Christmas Day". **Restore** lifts an Added Holiday's Remove. A Synced one it hands back to Sync: it clears Removed and Corrected and puts back the last-Synced values, Dropping it if HolidayAPI no longer lists it. It asks only when it loses edits or Drops the Holiday, listing HolidayAPI's values that go back (and "…so restoring it Drops it. You can't undo that."), and toasts "Restored Christmas Day" (or "…: HolidayAPI no longer lists it, so it's Dropped", which the action answers with where to go, as a redirect can't carry it). Repeating either, or restoring one with nothing to restore, succeeds quietly. A restore after Sync Dropped the Holiday restores nothing and toasts "Couldn't restore Christmas Day: Sync dropped it", showing it read-only. Each is one Change of kind `edited`, so the Changes tab shows Removed going from No to Yes, or back, and everything a Restore put back.
- **A Holiday's page** shows its badges (Added by hand, Corrected, Removed, Dropped) and, on Details, its name, date, Observed date and Regions by name ("Nationwide" for none), as the Changes tab shows them. A Corrected Holiday's Details show, muted under each field it differs in, HolidayAPI's value ("HolidayAPI: 5 May 2026"), and "HolidayAPI no longer lists this holiday" when so. HolidayAPI's uuid is never shown. Its actions follow its state: Edit and Remove, plus Restore once it's Corrected, Restore alone once it's Removed, and none once it's Dropped.
- **The Sync page** opens from Sync beside the Countries' heading. Its year select offers last year, this year, the next two, and every year with a Sync or Holidays; `?year=` picks the year (the current one without it) and opens its row. Sync starts that year's Sync at once, with no confirm, toasting "2027's Sync started". Only one runs at a time, across every year: while one is going, Sync is disabled, saying which year is running, and a page that started one after another began toasts "A Sync is already running" and reloads to show it. A run stuck past 15 minutes doesn't hold Sync back: starting another marks it failed ("stopped responding"). While a run is going, its card shows the year, who started it and when, a progress bar, "40 of 249 Countries", its counts and failed Countries so far, and the page reloads about every 2 s, but not in a hidden tab, until the run has an outcome. The bar is amber while the run goes; once it ends, the card stays (until you close it with its ×, disabled while the run goes, or leave the page) with the bar green if it finished, with or without failed Countries, or red if it failed, matching the toasts' icons. A page opened with no run going shows no card. The Years table shows each year's latest run, newest year first: its outcome (Synced, Finished with failures, Failed, Running), when it started (exactly on hover), who started it, the year's Holidays in use now (across every Country, neither Removed nor Dropped, so a run that changed nothing still shows the year has them) and its counts, with "Last Synced …" or "Never fully Synced" when it failed. The open row leads with the year's Holidays in use ("2027 has 312 Holidays.", or "has no Holidays."), then says a running run is still running, with how far it's got and its counts so far, or gives a failed run's reason and how far it got, or a finished run's counts, then the failed Countries, each linking to its Holidays for the year; a year with no runs "has never been Synced". Each run is in `syncs` ([below](#the-database)), read through the data factory, which also starts a run and launches it (`app/sync/launch.server.ts`).
- **The licence error**: while the latest finished run of any year was stopped by HolidayAPI (licence or quota, or key refused), an error that can't be dismissed shows across the top of every page, the Sync page included: "HolidayAPI rejected our licence, or our quota ran out, on the last Sync (8 Dec 2026, by Jane Doe). Holidays won't update until it's fixed.", linking to that run's year on the Sync page. A failed Country, a run that failed otherwise, or one still running doesn't touch it; a later run that finished, with or without failed Countries, clears it. The root loader reads it through the data factory (`licenceError()`), for Administrators only.

It was admitted into the platform's `apps` list by one platform change ([ADR 0023](../../docs/adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)), so `@poc/chrome` type-checks `slug="holidays"`.

**Only Administrators use it.** Its entry is `gated`, so the Shell asks FGA (`can_view` on `app:holidays`), shows Holidays in the navigation only to those it lets view it, Administrators, and answers 404 for `/holidays` to anyone else. It also has `notifies: true`, so Administrators, and only they, get a Holidays folder in the Inbox. Holidays refuses anyone else itself, by asking FGA, as the platform does ([ADR 0036](../../docs/adr/0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)), so making or removing an Administrator in Access reaches it. Its root's last middleware, the vendored `@poc/fga/react-router.server`'s `appGate("holidays", rootData)`, is a live Check of `can_view` on `app:holidays`, as the request's User (the Impersonated one, while an Impersonation runs), through Holidays' own read-only client ([FGA](#fga)), asked before any loader or action runs, so a page's data (`.data`, `?_routes=` included) and its actions are refused too. Its refusal carries the root's data (the frame's, the User, Isolation's chrome), which `Layout` and the error boundary read with the vendored `@poc/frame`'s `useRootData`. In Isolation its sidebar too shows the Apps FGA says the User sees (`appsVisibleTo` of the request's asker, handed to the vendored chrome's `isolationData`), Home, Inbox and Settings alone with a retry while FGA is unavailable. A User FGA says no to sees `NotPermitted` ("Only Administrators can use Holidays.") in place of any page, a missing one included, since a framed page can be opened by its own address. When FGA doesn't answer (it times out twice or throttles), the gate answers 503 and every page shows "Holidays couldn't check your access" with Try again: never Not permitted.

## Setup

From a clean checkout, with Node 24 (`.nvmrc`) and AWS credentials for the platform's account:

```sh
cd external/holidays
# Its postinstall runs `sst install`: SST's platform types and providers,
# which `npm run typecheck` needs. It deploys nothing.
npm ci
cp .env.example .env
```

Then, once per tenant, set the secrets (below), and run the platform's stage first ([Shell mode](#shell-mode)).

Holidays has its own SST app, `poc-holidays`, in `sst.config.ts` and `infra/`: the platform's AWS account, `eu-west-2`, Auth0 tenants and stage names, with its own pinned `sst` version, which started at the platform's. It declares Holidays' site, `Holidays`, its own Auth0 client, linked as `HolidaysAuth`, its database, linked as `HolidaysDatabase` ([The database](#the-database)), and where it asks FGA, linked as `HolidaysFga` ([FGA](#fga)), and it links the platform's `Auth0`, `SignOutRecord`, and off `qa` `ImpersonationRecord` and `ImpersonationLookup`, which `platformLinks()` rebuilds from what the platform publishes to SSM ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). The site gets `SHELL_URL` and `APP_URL` from the platform's hostname convention, repeated in `infra/domain.ts`, `POC_IMPERSONATE` from `impersonationEnvironment()`, and the Maintenance switch's name and read grant from `platformMaintenance()` ([Maintenance](#maintenance)).

### The secrets

Holidays has two kinds of secret: our HolidayAPI key, `HolidayApiKey` ([below](#the-holidayapi-key)), and the `poc-holidays-deploy` machine-to-machine client's, on each tenant, which deploys Holidays' Auth0 client and nothing else.

| Secret              | Value                                       |
| ------------------- | ------------------------------------------- |
| `Auth0Domain`       | the tenant's canonical `*.auth0.com` domain |
| `Auth0ClientId`     | `poc-holidays-deploy`'s client id           |
| `Auth0ClientSecret` | `poc-holidays-deploy`'s client secret       |

Create `poc-holidays-deploy` in the tenant's dashboard (Applications → Create Application → Machine to Machine), authorized for the Auth0 Management API with only these scopes:

- `read:clients`, `create:clients`, `update:clients`, `delete:clients`
- `read:client_keys`, `update:client_keys` (reading the client's secret back, and setting how it authenticates)
- `read:connections`, `update:connections` (looking `Global` up, and enabling the client on it)

So it can't change the tenant's settings, Actions or grants, and it can be revoked on its own. Set the secrets for every personal stage with `--fallback`:

```sh
npx sst secret set Auth0Domain <tenant>.auth0.com --fallback
npx sst secret set Auth0ClientId <client id> --fallback
npx sst secret set Auth0ClientSecret <client secret> --fallback
```

### FGA

Holidays asks FGA itself, with its own `holidays` client, read-only on the platform's store, so it can be revoked or rotated without touching the platform's clients. `infra/fga.ts` links it to the site as `HolidaysFga`, in `@poc/fga`'s `FgaLink` shape, and `app/lib/fga.server.ts` builds an asker from it for each request:

- **Under `sst dev`** (Shell mode and Isolation), it asks the local OpenFGA's `dev` store, the one the platform's servers ask, with no credentials. It reads the store's ids from the platform's `.fga-keys.json` at the repo root, which the platform's `npm run dev` writes (through `npm run fga:dev`). Without that file, `npm run dev` stops and says so.
- **On `qa` and production**, it asks the stage's Auth0 FGA store, reading the API URL, token issuer, store id and model id the platform publishes under `/poc/<stage>/platform/fga/…` (`api-url`, `issuer`, `store-id`, `model-id`), as the `holidays` client, from two secrets:

| Secret                    | Value                          |
| ------------------------- | ------------------------------ |
| `FgaHolidaysClientId`     | the `holidays` client's id     |
| `FgaHolidaysClientSecret` | the `holidays` client's secret |

Make the `holidays` client on the stage's store in Auth0 FGA's dashboard (Settings → Authorized Clients), with only the "Read and query" permission, beside the platform's `deploy`, `writer` and `reader` (the platform's docs/development.md, "A stage's FGA"). Set its secrets for the stage alone, by hand or from `.env.<stage>` with `npm run secrets:set -- --stage <stage>`:

```sh
npx sst secret set FgaHolidaysClientId <client id> --stage qa
npx sst secret set FgaHolidaysClientSecret <client secret> --stage qa
```

Personal stages need neither.

### The HolidayAPI key

`HolidayApiKey` is our HolidayAPI key, on the States & Provinces plan. It's linked to Sync's Lambda alone ([Sync](#sync)), so nothing else can call HolidayAPI. Isolation doesn't need it. Set it once with `--fallback`, which every personal stage shares, and once for `qa` ([`qa`](#qa)):

```sh
npx sst secret set HolidayApiKey <key> --fallback
```

Production sets its own.

### Setting them from `.env`

`npm run secrets:set` sets them from `.env` (`scripts/set-secrets.sh`), each from its upper-case variable, listed in `.env.example`: the first four on every stage, and the `holidays` FGA client's two only with `--stage qa` or `--stage production`:

| Variable                     | Secret                    |
| ---------------------------- | ------------------------- |
| `AUTH0_DOMAIN`               | `Auth0Domain`             |
| `AUTH0_CLIENT_ID`            | `Auth0ClientId`           |
| `AUTH0_CLIENT_SECRET`        | `Auth0ClientSecret`       |
| `HOLIDAY_API_KEY`            | `HolidayApiKey`           |
| `FGA_HOLIDAYS_CLIENT_ID`     | `FgaHolidaysClientId`     |
| `FGA_HOLIDAYS_CLIENT_SECRET` | `FgaHolidaysClientSecret` |

It fails, setting none, if any it needs is missing or empty, and passes its arguments on to `sst secret set`, so `npm run secrets:set -- --fallback` sets every personal stage's. With `--stage <stage>` it reads `.env.<stage>` instead of `.env`, if that exists: `npm run secrets:set -- --stage qa` sets `qa`'s from `.env.qa`.

### The platform's Auth0 settings are the reference

Holidays' client, in `infra/auth.ts`, is declared as the platform declares a Platform App's in its `infra/auth.ts`: `regular_web`, named `poc-<stage>-holidays`, RS256 pinned, `/auth/callback`, a logout URL back to its own `/` everywhere but `qa` ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)), `initiateLoginUri` on `qa`, `ClientCredentials`, a random cookie secret, and one `ConnectionClient` on the database connection, looked up by name. When the platform changes how it declares its Apps' clients, change Holidays' to match. The tenant's settings are the platform's alone.

### `.env`

`.env` (gitignored, from `.env.example`) holds the secrets' values for [`npm run secrets:set`](#setting-them-from-env), and `POC_IMPERSONATE`, the emails an Administrator may impersonate ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)). Who is an Administrator, and so may start one in Isolation, FGA says: `app/lib/auth.server.ts` passes `@poc/auth` an `isAdministrator` that asks `administrator` on `platform:poc` through `HolidaysFga` (`holidaysAdministratorCheck` in `app/lib/fga.server.ts`). It's Holidays' own, apart from the platform's: `npm run dev` reads it in `sst.config.ts`, and `npm run dev:isolated` loads it through `sst shell`. A value on the command line wins. In Shell mode, list the same emails as the platform's `.env`, so Holidays honours the Impersonations the Shell starts.

## Shell mode

Holidays framed by the Shell at `http://platform.poc.localhost:5173/holidays`, with each on your personal stage. Both default to the same stage name, so they find each other with no configuration.

1. In the platform's checkout, `npm run dev`, as usual. Its first run on a stage publishes the values Holidays rebuilds its links from, and it sets the local OpenFGA up and writes `.fga-keys.json`, whose `dev` store Holidays asks ([FGA](#fga)). Who may use Holidays is then FGA's `dev` store's Administrators: the platform's `POC_ADMINISTRATORS`, and whoever Access makes one.
2. In **its own terminal** (a new window or tab, not a pane of the platform's `sst dev` multiplexer), from `external/holidays/`:

   ```sh
   npm run dev
   ```

   It runs `sst dev`, which deploys Holidays' Auth0 client and links, then runs `react-router dev` at `http://holidays.poc.localhost:5180`, on a strict port, and a `Database` pane that runs `npm run db:dev` ([The database](#the-database)).

Sign-in, sign-out, the theme, navigation and Impersonation then work as for a Platform App. Holidays' own URL, opened directly, puts you back in the Shell through its Bridge.

In Shell mode, the Sync page Syncs for real: its action invokes Sync's Lambda, which `sst dev` runs on your machine, on HolidayAPI with the shared fallback `HolidayApiKey`, and which announces on your stage's Bus, so the Inbox tells you when it finishes ([The Notification](#the-notification)).

## Isolation

```sh
npm run dev:isolated
```

It runs Holidays alone, without the Shell and with no platform process running ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)): `sst shell --target Holidays` hands it its links, then `react-router dev` runs with `POC_ISOLATED=1`. It draws the navigation and header itself, and signs itself in and out. It uses the same port as `npm run dev`, so it can't run alongside it.

`sst shell` hands out the links your stage had when `npm run dev` last deployed it, so Isolation needs a deploy that has every resource Holidays now links. Whenever a change adds a link (as `HolidaysDatabase` and `HolidaysFga` did), or on a new stage, run these in order:

1. Set `HolidayApiKey` if your stage has no value for it ([The HolidayAPI key](#the-holidayapi-key)). Sync's Lambda links it, so `npm run dev` won't deploy without it, though Isolation itself never calls HolidayAPI.
2. Run `npm run dev` until it's up, then stop it. This deploys the new resources, and its `Database` brings the database up and migrates it.
3. Run `npm run dev:isolated`.

Otherwise it fails on its first request with `"HolidaysDatabase" is not linked in your sst.config.ts`, naming whichever link is missing. Isolation doesn't start the database: after Docker restarts, run `npm run db:up` first, and run `npm run db:migrate` after pulling new migrations.

In Isolation, the Sync page's Sync runs Sync's core in the server process without waiting for it, on the fake source (`app/sync/fake-source.ts`: a handful of Countries, the rest empty, 1.5 s per call, so you can watch it work). It never calls HolidayAPI. Isolated Holidays announces nothing: its writes and Syncs still add their Events to the outbox, but its publisher (`app/lib/publisher.server.ts`) drops whatever a drain hands it, so the stage's Copies never hear of the fake source.

## `qa`

On `qa`, Holidays runs at `https://holidays.poc.qa.testglobal.net`, framed by the Shell at `https://platform.poc.qa.testglobal.net/holidays`. Its site declares that hostname on the `qa` zone (`poc.qa.testglobal.net`, in the platform's account), looked up by name as the platform looks it up, with its own certificate and DNS record, which SST creates and removes with Holidays' stage. On `qa` its Auth0 client has no logout URL, since only the Shell signs out there ([ADR 0006](../../docs/adr/0006-an-isolated-app-runs-without-the-shell-and-signs-itself-out.md)), and has `initiateLoginUri`, which Auth0 accepts only over https. It links no Impersonation records and gets no `POC_IMPERSONATE`: Impersonation is dev-only ([ADR 0015](../../docs/adr/0015-impersonation-is-a-dev-only-record-keyed-by-sid.md)).

1. **The secrets**: create `poc-holidays-deploy` on the `qa` tenant, with the same scopes as [above](#the-secrets), and set its three secrets for `qa` alone:

   ```sh
   npx sst secret set Auth0Domain <qa tenant>.auth0.com --stage qa
   npx sst secret set Auth0ClientId <client id> --stage qa
   npx sst secret set Auth0ClientSecret <client secret> --stage qa
   ```

   And our HolidayAPI key, for `qa`'s Syncs:

   ```sh
   npx sst secret set HolidayApiKey <key> --stage qa
   ```

   And the `holidays` FGA client's, made by hand on `qa`'s store ([FGA](#fga)):

   ```sh
   npx sst secret set FgaHolidaysClientId <client id> --stage qa
   npx sst secret set FgaHolidaysClientSecret <client secret> --stage qa
   ```

   Or put all six in `.env.qa` and run `npm run secrets:set -- --stage qa` ([Setting them from `.env`](#setting-them-from-env)).

2. **The platform first**: deploy the platform to `qa` (`npm run deploy:qa` in its checkout), from a commit with Holidays' Admission. That publishes the values Holidays rebuilds its links from, under `/poc/qa/platform/…`, its FGA store's included, and gives the Shell Holidays' URL, for its navigation and `frame-ancestors`.
3. **Then Holidays**, from `external/holidays/`:

   ```sh
   npm run deploy:qa
   ```

   Its deploy fails when the platform's `qa` stage hasn't published its values, or when the vendored Contract level is below the platform's `qa` floor. Otherwise it publishes its level (2, since Holidays asks FGA itself) at `/poc/qa/apps/holidays/contract`, which the platform's next `qa` deploy checks a raised floor against.

4. **After the first deploy**, an Administrator opens the Sync page on `qa` and Syncs the current year, then, once it has finished, the next year. Until then `qa` has no Holidays.

## The database

Holidays owns a Postgres database, as each Platform App does ([ADR 0010](../../docs/adr/0010-each-app-owns-its-database.md), [ADR 0026](../../docs/adr/0026-an-external-app-owns-an-aurora-cluster-in-the-platforms-private-subnets.md)), reached through Kysely and `pg` with the vendored `@poc/db`, laid out as the platform's per-App pattern ([`@poc/db`'s README](../../packages/db/README.md#the-per-app-pattern)): `db/` holds its migrations (`migrations/index.ts` lists them), its seed, its generated `types.ts`, `local.ts`, `scripts.ts` and `migrator.ts`. Its seed holds no Holidays and no Sync runs, on any stage, so a reseed never fights Sync or an Administrator's edits. Its tables:

- **`holidays`**: our own id (a ULID), the Country (alpha-2) and year, the shown values (name, date, Observed date only when it isn't the date, Regions with none meaning nationwide), HolidayAPI's uuid (none for an Added Holiday), what the last Sync said (`synced_name`, `synced_date`, `synced_observed`, `synced_regions`, and `synced_listed`, whether HolidayAPI still lists it), the markers `corrected`, `removed` and `dropped`, `version`, and the audit columns. A Synced Holiday is unique on (Country, uuid, year), and a Holiday's date is in its year. Removed is a flag, never a delete.
- **`regions`**: each Country's Regions, by ISO 3166-2 code, with their English names, as Sync last took them from HolidayAPI's Countries. Sync adds and renames them and never removes one. A grouping such as England and Wales (`GB-EAW`) is never one.
- **`syncs`**: every Sync run, kept for good: its year, the Administrator who started it and when, when it finished, its outcome (`finished`, `finished-with-failures` or `failed`) and a failed one's reason (`licence`, `key-refused`, `other`, `stopped-responding`), the Holidays it added, updated, dropped and kept, the Countries done, failed and in all, and the failed Countries with their reasons (`failures`). A partial unique index on the running row (no outcome yet) lets only one run go at a time, across every year.
- **`history`**: each Holiday's History, `@poc/history`'s table with record kind `holiday` ([ADR 0027](../../docs/adr/0027-history-is-a-package-of-its-own-with-an-open-record-kind.md)). Each write adds exactly one Change in its own transaction ([ADR 0018](../../docs/adr/0018-each-app-keeps-an-insert-only-history-written-in-the-writes-transaction.md)): a Holiday's first holds every field (Name, Date, Observed date, Regions, Removed, Dropped, Corrected), never its uuid or what Sync said.
- **`country_years`**: each Country-year's snapshot `version` ([Announcing Country-years](#announcing-country-years)). A row means it has been announced, even with no Holidays. `holidays_app` never deletes one.
- **`outbox`**: the Events writes and Syncs committed and no drain has published yet, as Entities' outbox ([ADR 0044](../../docs/adr/0044-an-external-app-whose-records-others-copy-announces-them-through-an-outbox.md)). `holidays_app` deletes from it as a drain publishes.

Loaders and actions reach it only through the data factory, `createHolidaysData(db, user)` in `app/data/holidays.server.ts`, which the root middleware puts in the router context as `holidaysDataContext`, on the process's one `Kysely` (`app/lib/db.server.ts`, from `Resource.HolidaysDatabase`). Countries aren't a table: the factory searches and pages `@poc/ui`'s `countries`.

### Locally

Holidays' database is `holidays` in the platform's one local Postgres, the `poc` Docker container, started from the vendored `@poc/db/local`, so it needs no container of its own. Its owner role is `holidays` (password `holidays`), which migrates and seeds, and Holidays connects as `holidays_app` (password `holidays_app`), which reads, inserts and updates, but never deletes or creates a table.

| Script                    | Runs                                                                        |
| ------------------------- | --------------------------------------------------------------------------- |
| `npm run db:dev`          | `db:up`, `db:migrate`, then `db:seed`: what `npm run dev`'s `Database` runs |
| `npm run db:up`           | starts the shared container and provisions Holidays' roles and database     |
| `npm run db:down`         | stops the shared container, every App's (`-- -v` deletes its data too)      |
| `npm run db:migrate`      | runs the role step, then every pending migration                            |
| `npm run db:migrate:down` | reverts the latest migration                                                |
| `npm run db:seed`         | reseeds                                                                     |
| `npm run db:reset`        | drops `holidays`, then creates, migrates and seeds it again                 |
| `npm run db:types`        | regenerates `db/types.ts` from the migrations, without Docker               |

They run `db/scripts.ts` through `tsx`, since Node doesn't strip types under `node_modules`, where the vendored `@poc/db` is. To add a migration, add a timestamp-prefixed file to `db/migrations/`, list it in `index.ts`, run `npm run db:migrate`, then `npm run db:types`, and commit `db/types.ts`: `npm run typecheck` fails until you do. Each migration stays backwards-compatible with the code one deploy behind, and an applied one is never edited ([ADR 0012](../../docs/adr/0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).

Tests get their own copies: `vitest.global-setup.ts` builds a migrated, seeded `holidays_test_…` template each run, and each test file's `testDb()` copies it ([`@poc/db`'s test harness](../../packages/db/README.md#the-test-harness)). So `npm test` needs Docker running.

### On deployed stages

`infra/database.ts` copies the platform's `declareAppDatabase` and `withRdsCertificates` (`infra/database.ts` in the platform), which are the reference: when the platform changes how it declares an App's database, change Holidays' to match. On a deployed stage it declares:

- **Holidays' network**: the platform's two private subnets, read with `platformNetwork()` from what the platform publishes under `/poc/<stage>/platform/network/…`, and `HolidaysSecurityGroup`, Holidays' own security group, which lets in Postgres from itself and from the platform's NAT instance's group, for Session Manager. It never joins the platform's `StageSecurityGroup`, so it can't reach the platform's clusters. The cluster, migrator and site all join it; the site reaches Auth0 through the platform's NAT.
- **`HolidaysCluster`**, an Aurora Serverless v2 cluster (Postgres 17, 0 to 2 ACU, pausing after 30 minutes idle), with production's protections as the platform's.
- **`HolidaysDatabase`**, the link the site reads, as `holidays_app` with a `RandomPassword` (bump its `rotation` keeper to rotate it), over verified TLS: the site's server gets the RDS certificates through `withRdsCertificates`.
- **`HolidaysSync`**, Sync's Lambda, in Holidays' network with the RDS certificates ([Sync](#sync)).
- **`HolidaysOutboxSweep`**, a `CronV2` publishing what the drains left in the outbox, as `holidays_app` ([Announcing Country-years](#announcing-country-years)).
- **`HolidaysMigrator`**, run on every deploy by `HolidaysMigration`, before the site updates. As the cluster's master user, it runs the role step, setting `holidays_app`'s password, then the migrations, then, off production, the seed, then drains the outbox. A failed migration fails the deploy. It returns the latest migration's name, which the site gets as `HOLIDAYS_DATABASE_MIGRATION` (`none` until there's one), so the site updates only when the schema changes.

To reach the cluster by hand, forward a port through the platform's NAT instance with Session Manager, as for the platform's clusters ([docs/development.md](../../docs/development.md)). Remove Holidays' stage before the platform's: the cluster sits in the platform's subnets.

## Sync

Sync's core is `app/sync/sync.server.ts`: `startSync(db, { year, by })` marks a run stuck past 15 minutes failed ("stopped responding") and adds the running run, or answers `undefined` while another runs; `runSync(db, id, { source, announce })` runs it to its end; `sync` does both. A **source** (`app/sync/source.ts`) has `countries()` and `holidays(countries, year)` in Sync's own shape; `app/sync/fake-source.ts` is the in-memory fake, over invented fixtures, never recorded, that can answer chosen errors.

- **The real source** is the HolidayAPI client, `app/sync/holiday-api.ts`: `/countries` once, then `/holidays` for up to 10 Countries a call, always with `public=true` and `subdivisions=true`. A holiday's `subdivisions` are its Regions (none for nationwide), and a holiday naming a Region as its `country` is that Region's, in its Country. An error answer (`{ status, requests, error }`, or anything else with an error status) is the source's error, with its status and HolidayAPI's words but never the URL, which holds our key. A failure to reach HolidayAPI is let through as it is.
- **Sync's Lambda**, `HolidaysSync` (`infra/sync.ts`, `app/sync/lambda.ts`), runs a started run on the real source, then publishes the outbox on the platform's Bus: the Country-years the run announced and its `Sync finished`. The site's action invokes it asynchronously with the run's `id` (`app/sync/launch.server.ts`), with retries off, so a run is never run twice. It runs for at most 15 minutes, after which the next Sync marks a run still going failed. It links `HolidaysDatabase`, `HolidayApiKey` and the platform's `Bus` (`platformBus()`, with `events:PutEvents` on it alone), in Holidays' network on deployed stages, reaching HolidayAPI and the Bus through the platform's NAT. Only the Lambda holds the key: the site links the Lambda only to invoke it. If the site can't invoke it, the run fails at once ("something went wrong"). In Isolation the site runs Sync itself instead ([Isolation](#isolation)).

- **Countries** are `@poc/ui`'s 249, in batches of 10, each one call for the Countries in it the source lists (HolidayAPI's `UN` and `XK` are ignored). A batch that errs with anything but the below is asked for again one Country at a time, failing only those that still err. A `429` is retried twice (after about 1 s, then 4 s), then stops the run for the licence or quota; a `401` (the key) or `402` (the licence) stops it at once.
- **Each Country** is one transaction: its Regions, its Holidays and their Changes by System, and the run's progress. Groupings are expanded (`GB-EAW` to England and Wales, `GB-GBN` to Great Britain's three, `GB-UKM` to all four); any other Region the source's Countries don't list fails the Country, as does one that can't be saved. An Observed date that's the date is saved as none.
- **Merging**, by (Country, uuid, year): a newly listed Holiday is added; a listed one nobody Corrected follows the source, Removed or not (a Remove is never lifted), and a Dropped one comes back; an unlisted one nobody Corrected is Dropped; a Corrected one never changes, and counts as kept when Sync would otherwise have changed or Dropped it; an Added one is never touched. What the source said (`synced_*`, `synced_listed`) is always refreshed, which isn't a Change. Each write leaves one Change by System, its Regions by name.
- **Each Country's merge** announces its Country-year, in its transaction, on its first successful merge and later only when it added, updated or Dropped a Holiday ([Announcing Country-years](#announcing-country-years)). A failed merge rolls back, announcing nothing.
- **The outcome** is `finished`, `finished-with-failures` (any failed Country) or `failed` (stopped). Its `Sync finished` Event, `@poc/events`' shape, goes in the outbox in the outcome's transaction. Then `runSync` drains the outbox to the `publisher` it's given; a failure to publish is logged, and the sweep publishes what's left. A run marked failed for stopping responding isn't announced.

### The Notification

When a Sync finishes, finishes with failures or fails, the Administrator who started it gets a Notification in the Holidays folder of their Inbox, and nobody else does. Opening it takes them to `/holidays/sync?year=<year>`, the Sync page for that year.

- **Sync's Lambda announces it**, once, after committing the run's outcome: the `Sync finished` Event from `poc.holidays` on the platform's Bus, `@poc/events`' shape ([ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)). Its `id` is the run's ULID, which the Inbox makes Novu's `transactionId`, so a repeat is deduped. Its `by` is the Administrator who started it, with their email, which is who the Inbox tells.
- **The Inbox words it**, in the platform (`packages/inbox/subscriber/sync.ts`): "2027's Holidays Synced" with the counts; "2027's Sync finished with failures" with the counts and how many Countries failed; or "2027's Sync failed" with how far it got and why (our licence, our key, or something else).
- **A failed publish is logged** ("Sync `<id>`'s Events weren't all published"), and the Notification waits in the outbox for `HolidaysOutboxSweep`. The run's outcome stands, and the Sync page shows it.
- **No Notification** comes for a run marked failed for stopping responding, which isn't announced, nor from Isolation, which announces nothing, nor when the site couldn't invoke the Lambda.

## Announcing Country-years

Entities keeps a Copy of Holidays by **Country-year**, and Account keeps one too, for an Account's Holidays tab ([ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)), so Holidays announces each Country-year whole, as one snapshot, whenever a write changes it ([ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md), `@poc/events`' [Country-year snapshots](../../packages/events/README.md#country-year-snapshots)). `app/data/country-years.server.ts` builds and outboxes it.

- **Each write** to a Country-year (an Administrator's Add, Edit, Remove or restore, or a Sync's Country merge) locks and bumps its `country_years` row, adding it at version 1 the first time, and adds a `Holidays changed` snapshot at that version to the outbox, all in the write's own transaction (ADR 0044). The lock orders the snapshots as their writes committed, so a Copy, applying only a newer version, never rolls one back. An Edit that changes nothing writes and announces nothing; a Sync's merge announces its first time and then only when it changed a Holiday.
- **A snapshot** holds the Holidays that count, neither Removed nor Dropped, with their Regions in `@poc/ui`'s codes: `app/lib/snapshot-regions.ts` renames HolidayAPI's older ISO 3166-2 codes by a hand-kept table, and leaves out a code with no equivalent. A Holiday none of whose Regions map is left out, since none would mean the whole Country. Holidays' own data keeps HolidayAPI's codes.
- **The drains**: the site drains the outbox after each write's commit (`drainAfterWrite`, waiting at most 2 s), Sync's Lambda once a run is done, and the migrator after each deploy. **`HolidaysOutboxSweep`** (`infra/database.ts`, `db/sweep.ts`) publishes whatever they left: daily while the cluster can pause, every minute once it can't. All four link the platform's `Bus` with `events:PutEvents` alone (`platformBus()`).
- **The order on each stage**: the platform, whose `AccountSubscriber` hears the snapshots (`Holidays changed` and `Holidays announced` alone), then Entities, whose rule on the Bus hears them, then Holidays, then `npm run announce`. A snapshot no rule matched is lost: the outbox can't rescue it. On a stage where Holidays already announces, a platform deploy that first gives Account its Copy needs `npm run announce` run again to fill it.

### Refilling the Copies

The migration that added `country_years` gave every Country-year with Holidays version 1, without announcing any. The previous deploy's server keeps writing until the new one takes over, so a Country-year it first gave Holidays in that window has no row: `npm run announce` gives any such one version 1 first, as the migration did, so it's announced too. `npm run announce` (`db/announce-script.ts`, `announceCountryYears` in `app/data/announce.server.ts`) publishes one `Holidays announced` per Country-year at its current version, as a write would snapshot it, 10 at a time ([ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)). It reads as `holidays_app` and writes nothing. Run it on each stage once Holidays' first deploy with announcing is in, and again whenever Entities' or Account's Copy needs refilling, such as after the platform first deploys Account's, or after Events were lost in a failure queue. Both Copies hear it. It's safe to run again: each applies only a version newer than it holds. If PutEvents refuses some, it carries on, says how many, and exits non-zero: run it again.

1. **Locally**, on your own stage, once the platform's `npm run dev` has run there: it reads your local `holidays` and announces onto your stage's Bus.

   ```sh
   npx sst shell -- npm run announce
   ```

2. **On `qa` and production**, through Session Manager:
   1. Forward a port to the cluster's host through the platform's NAT instance, as [docs/development.md](../../docs/development.md) shows, and leave it running.
   2. Announce through it. `PGHOST` and `PGPORT` point it at the forward, keeping the link's user and password; the certificate names the cluster's host, not `localhost`, so TLS isn't verified:

      ```sh
      npx sst shell --stage <stage> -- env PGHOST=localhost PGPORT=15432 npm run announce
      ```

## Maintenance

Holidays honours **Maintenance** ([ADR 0048](../../docs/adr/0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)) through the vendored `@poc/auth`. The platform's `npm run maintenance -- on holidays --stage <stage>`, or `on suite`, shuts it, and `off` reopens it. The root's maintenance middleware, first in its chain, then answers every request, `/auth/*` and actions included, with a 503 and the maintenance page, before Isolation and sign-in, framed, at its Own URL and in Isolation. So no Sync can start, while one already running in Sync's Lambda finishes. `HolidaysOutboxSweep`, its one scheduled job and its row in the platform's `infra/writers.ts`, skips its runs, leaving the outbox as it is until Holidays reopens. Its site and sweep read the switch, `/poc/<stage>/platform/maintenance`, with `ssm:GetParameter` on it alone, from the vendored `platformMaintenance()` (`infra/maintenance.test.ts` holds it to it); Sync's Lambda doesn't. In Isolation and tests, set `POC_MAINTENANCE` to the switch's JSON instead. **Planned Maintenance** ([ADR 0054](../../docs/adr/0054-planned-maintenance-is-announced-in-the-switch-under-its-own-key-and-never-starts-by-itself.md)) shuts nothing: the Shell shows its banner, so Holidays needs nothing for it in Shell mode, and in Isolation the root loader hands the vendored reader's `plannedFor("holidays")` to `isolationData`, so the vendored chrome shows the suite's banner and Holidays' own above the page, rendered once and never polled.

## Licence lapsed

HolidayAPI's terms let Holidays keep what Sync takes only while we subscribe, and require deleting it all if we don't renew. `npm run purge` does that ([ADR 0030](../../docs/adr/0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md)): `purge` in `db/purge.ts`, in one transaction, deletes every Holiday with a HolidayAPI uuid, whatever its markers (Corrected, Removed, Dropped or none), with all of its History, the one exception to History being insert-only; the Regions no Added Holiday uses; and every Sync run but the latest one HolidayAPI stopped, so the licence error keeps showing. Added Holidays, their History and the Regions they use stay. After it, a Corrected Holiday's edits are gone with it.

Entities' and Account's Copies hold HolidayAPI's Holidays too, so in the same transaction the purge announces every Country-year in `country_years` again ([ADR 0056](../../docs/adr/0056-holidays-purge-reaches-entities-copy-by-announcing-each-country-year-again.md), [ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)), as [Announcing Country-years](#announcing-country-years) does for a write: it bumps each one's version and outboxes a `Holidays changed` snapshot of what's left, its Added Holidays, or none. Each Copy replaces its row with it, so it drops the rest, and a snapshot sent before the purge, at a lower version, can't put them back. The Country-years stay held, nearly empty. Run under `sst shell`, which links the stage's `Bus`, the script then publishes the outbox; otherwise the snapshots wait for `HolidaysOutboxSweep` (daily while the cluster can pause).

It runs as the database's owner, never `holidays_app`, which may never delete History: as `holidays_app` it refuses and deletes nothing. It also refuses while a Sync runs, which would put HolidayAPI's Holidays back (a run stuck past 15 minutes doesn't count). It asks you to type `purge` first (`npm run purge -- --yes` doesn't), then says how many Holidays, Changes, Regions and Sync runs it deleted and how many Country-years it announced again. Run it from `external/holidays/`. There's no kill switch for Sync: the dead key stops it.

1. **On `qa` and production**, through Session Manager, as each cluster's master user, which owns the database there ([On deployed stages](#on-deployed-stages)):
   1. Read the master user's connection: `npx sst shell --stage <stage> -- printenv SST_RESOURCE_HolidaysCluster` (its `host`, `username` and `password`). Not `HolidaysDatabase`, which is `holidays_app`.
   2. Forward a port to that host through the platform's NAT instance, as [docs/development.md](../../docs/development.md) shows, and leave it running.
   3. Purge through it, under `sst shell`, so the script publishes the snapshots to the stage's Bus. The certificate names the cluster's host, not `localhost`, so TLS isn't verified:

      ```sh
      PGHOST=localhost PGPORT=15432 PGDATABASE=holidays PGUSER=<username> PGPASSWORD=<password> PGSSLMODE=no-verify npx sst shell --stage <stage> -- npm run purge
      ```

   4. Check the snapshots reached Entities' and Account's Copies. The outbox is empty, through the same port forward (if it isn't, purge's publish failed: wait for `HolidaysOutboxSweep`, or run `npm run announce` as [Refilling the Copies](#refilling-the-copies) says):

      ```sh
      PGHOST=localhost PGPORT=15432 PGDATABASE=holidays PGUSER=<username> PGPASSWORD=<password> PGSSLMODE=no-verify psql -c "select count(*) from outbox"
      ```

      And neither failure queue holds anything from the purge: Entities' `EntitiesFailedEvents`, whose name starts `poc-entities-<stage>-EntitiesFailedEvents` (`aws sqs list-queues --region eu-west-2 --queue-name-prefix poc-entities-<stage>-EntitiesFailedEvents`), and the platform's `AccountFailedEvents`, whose name starts `poc-<stage>-AccountFailedEvents`, each show 0 for `ApproximateNumberOfMessages` (`aws sqs get-queue-attributes --region eu-west-2 --queue-url <url> --attribute-names ApproximateNumberOfMessages`). A snapshot lost in one leaves HolidayAPI's Holidays in that Copy until that Country-year changes again: run `npm run announce` to refill it, which republishes each Country-year at its purged version.

2. **Locally**, have each developer purge their own database, with `npx sst shell -- npm run purge` (no `PG*` variables: the local `holidays`, as `holidays`; `sst shell` so it publishes to their personal stage's Bus, which their `sst dev` Entities and platform's Account hear), or drop it all with `npm run db:reset`. Entities' local Copy is seeded from a fixture exported from HolidayAPI's data (`external/entities/db/seeded-holiday-country-years.ts`), which a purge doesn't reach: drop it, deleting the fixture and its seeding from Entities' seed, so the seed no longer writes HolidayAPI's data.
3. **Backups**: Aurora's automated backups keep the data until their retention period runs out: 35 days on production, 1 day (AWS's default) on `qa`. Delete any manual snapshots of each cluster: list them with `aws rds describe-db-cluster-snapshots --region eu-west-2 --snapshot-type manual --db-cluster-identifier <cluster>`, and delete each with `aws rds delete-db-cluster-snapshot --region eu-west-2 --db-cluster-snapshot-identifier <snapshot>`.
4. **The key**: once it's dead, remove `HolidayApiKey` from each stage: `npx sst secret remove HolidayApiKey --stage <stage>`.
5. **Confirmation**: if HolidayAPI asks, send them written confirmation that we've deleted what we took, with the date of each purge and when the backups' retention ran out.

## How stages fail

Each side removes only its own resources, and both fail closed, on a personal stage and on `qa` alike. Each message below shows as an error line of its own in the output of `npm run dev` or the deploy, besides Pulumi's wrapped error and its stack trace:

- **No platform stage**: until the platform's `sst dev` has run on the stage (or it's deployed, as on `qa`), Holidays' `npm run dev` or deploy fails with "no platform stage `<stage>`: run the platform's `sst dev` on `<stage>` first". The same happens once the platform's stage is removed. On `qa`, Holidays' site stays deployed until then, but nothing frames it, and its Bridge sends a visitor to a Shell that isn't there.
- **A stale snapshot**: when the vendored Contract level is below the platform's Contract floor, it fails with "re-vendor `@poc/*`" ([Re-vendoring](#re-vendoring)).
- **No platform FGA**: on a deployed stage, Holidays' deploy fails with "no FGA on stage `<stage>`" until the platform's deploy has published its FGA store under `/poc/<stage>/platform/fga/…`. Under `sst dev`, it stops when the platform's `.fga-keys.json` is missing: run the platform's `npm run dev` (or `npm run fga:dev`) first.
- **No platform network**: on a deployed stage, Holidays' deploy fails with "no platform network on stage `<stage>`: deploy the platform to `<stage>` first" until the platform's stage has published its network.
- **No domain**: Holidays runs only under `sst dev` and on `qa`. A deployed stage without a domain has no URLs, so it fails at once.
- **Holidays' stage removed**: the Shell still lists Holidays and frames its URL, but the frame doesn't load. On `qa`, Holidays' DNS record and certificate go with its stage, so `holidays.poc.qa.testglobal.net` no longer resolves. Holidays' published Contract level goes too, so it no longer holds the platform's floor down.

## Checks

Run these from `external/holidays/` before calling work done. The platform's root checks don't cover `external/`.

| Script                 | Runs                                                           |
| ---------------------- | -------------------------------------------------------------- |
| `npm run typecheck`    | `react-router typegen && tsc`, twice, then `db:types --verify` |
| `npm run lint`         | `eslint .`                                                     |
| `npm test`             | `vitest run`                                                   |
| `npm run format`       | `prettier --write .`                                           |
| `npm run format:check` | `prettier --check .`                                           |
| `npm run vendor`       | re-vendors `@poc/*`, then runs the rest                        |
| `npm run e2e`          | the Playwright suite, in Isolation ([e2e](#e2e))               |

- TypeScript and its strictness match the platform's (`~6.0.3`, `strict`, `verbatimModuleSyntax`, `isolatedModules`), because `tsc` type-checks the vendored `@poc/*` source as well as Holidays' own.
- **`@poc/db`'s tools** for `db:types`, `@electric-sql/pglite`, `kysely-codegen` and `prettier`, are its dev dependencies, so Holidays lists them as its own.
- The SST app is type-checked apart, with `tsc -p tsconfig.sst.json`, as the platform's root `tsconfig.json` checks its own: SST's platform source, which `sst.config.ts` pulls in, isn't written for the App's module options. It needs `.sst/platform`, which `npm ci`'s postinstall installs with `sst install`. It also checks the vendored `platformLinks()`, which uses SST's globals.
- `typecheck` last checks `db/types.ts` matches the migrations, as the platform's Apps do.
- `vitest.config.ts` is kept separate from `vite.config.ts`, because the React Router Vite plugin doesn't run under Vitest. Tests sit beside the code, against a test database as Worker's are ([Locally](#locally)): `app/root.test.tsx` that a User FGA lets view `app:holidays` sees the Countries, anyone else Not permitted, with no page's loader run, and that FGA not answering is a 503 with Try again, never Not permitted, against `@poc/fga/testing`'s fake asker in the router context; `infra/fga-link.test.ts` the `HolidaysFga` link's properties, from the platform's keys file under `sst dev` and from the published store and the `holidays` client's secrets on a deployed stage; the route tests, rendered with `createRoutesStub` and the data factory in the router context (`app/test/render.tsx`): `app/routes/countries.test.tsx` the Countries column's search, pages and links and a Country's redirect to its current year, `country-year.test.tsx` the year's list, picker, canonical redirects, not-found and columns, `country-year-calendar.test.tsx` the year's calendar, its days' marks, tooltips, links and popovers, and the highlight, `holiday.test.tsx` a Holiday's tabs, redirects, not-found and columns, and `holiday-new.test.tsx` Add, its validation, toasts and its one Change; `app/sync/sync.test.ts` Sync's core on the fake source, and the Country-years each merge bumps and outboxes, read with `app/test/outbox.ts`; the route tests for Add, Edit, Remove and restore, likewise, the Country-years their writes announce; `app/lib/snapshot-regions.test.ts` the Region-code mapping; `app/data/announce.test.ts` `npm run announce`; `db/sweep.test.ts` the sweep, on a fake EventBridge endpoint (`app/test/fake-bus.ts`) and under Maintenance; `app/sync/lambda.test.ts` Sync's Lambda putting the outbox on the fake endpoint once its outcome is committed, for each outcome, and logging a refused put; `app/sync/launch.test.ts` that a Sync launched in Isolation finishes and puts nothing on the Bus; `app/sync/holiday-api.test.ts` the HolidayAPI client against a stubbed `fetch`, with small hand-written bodies in HolidayAPI's shape, never recorded ones; `db/roles.test.ts` what `holidays_app` may do; `db/migrator.test.ts` the deployed migrator; `db/migrations.test.ts` the Country-years backfill; `db/purge.test.ts` what the purge deletes and keeps, History included, that the licence error survives it, that it outboxes each Country-year again at its next version with only its Added Holidays, and that it refuses as `holidays_app` or while a Sync runs; `app/maintenance.test.ts` the maintenance page with a 503 under Holidays' entry or the suite's, framed, at its Own URL and in Isolation, `/auth/*` included, and no Sync starting; `infra/maintenance.test.ts` that the site can read the switch; and `app/routes/not-found.test.ts` that any other path is a 404, which runs the root's middleware (sign-in, framing) on it. A loader's canonical redirects are tested as a client-side navigation runs them (`app/test/loader.ts`), whose request is the page's `.data`: read the page's path from a loader's `url`, never `request.url`.

### e2e

A small Playwright suite of Holidays' own, in Isolation, against the vendored `@poc/stub` standing in for Auth0 and the sign-out record ([ADR 0029](../../docs/adr/0029-an-external-app-runs-its-e2e-in-isolation-against-a-vendored-poc-stub.md)). It needs no AWS and no Auth0, but it needs Docker, for the local Postgres. Run it on demand, not with the checks above:

```sh
npx playwright install chromium   # first time
npm run e2e
```

- **Its servers** (`playwright.config.ts`, with ports, URLs, the client and Users in `e2e/config.ts`): the stub at `https://localhost:5381` (`e2e/stub.ts`), with a self-signed certificate `npm run e2e` makes first (`e2e/certificate.ts`, into git-ignored `e2e/.certificate/`), and Holidays as `dev:isolated` runs it at `http://holidays.poc.localhost:5380`, with its links at the stub and trusting its certificate through `NODE_EXTRA_CA_CERTS`. Chromium only, on ports of their own, so it runs alongside `npm run dev`, `npm run dev:isolated` and the platform's e2e. It reuses its own servers if they're already up.
- **Its FGA store** is `holidays-e2e`, in the local OpenFGA's container beside the platform's `dev` and `e2e` stores. Before Playwright starts, `npm run e2e` runs `e2e/fga.ts`, through the vendored `@poc/fga/local`: it starts the local OpenFGA (and Postgres) if they aren't running, makes the store up to date with the platform's model (creating it the first time), empties it and seeds the fixed tuples with alice its only Administrator, then writes the store's ids to git-ignored `e2e/.fga.json`, which Playwright's config hands Holidays as `HolidaysFga`. So the suite asks real OpenFGA, and never the `dev` store. Run the suite through `npm run e2e`: Playwright alone fails without that file.
- **Its database** is `holidays_e2e`, beside `holidays` in the shared container. The global setup (`e2e/global-setup.ts`, running `e2e/database.ts`) drops, creates, migrates and seeds it on every run, then Syncs 2026 into it in process, on the fake source with no delay, so each run starts with the same Synced Holidays and never touches dev data.
- **Its Users**: `alice`, an Administrator in the FGA store, signs in by default; `bob`, who isn't, with `test.use({ user: "bob" })`. FGA's `holidays-e2e` store decides what each may do, the Isolated navigation included. Import `test`, `expect` and `open` (which waits for the page to hydrate) from `e2e/test.ts`.
- **Its specs** (`e2e/tests/`): `sign-in.spec.ts`, alice, an Administrator as FGA says, sees the Countries and bob is refused; `sync.spec.ts`, Syncing 2027 from the Sync page and watching it finish with its counts, the only spec that Syncs, since one Sync runs at a time; and `holidays.spec.ts`, adding a Holiday, and editing a Synced one so it's Corrected, seeing it on its Changes tab, then Removing and restoring it. Tests run in parallel, so each changes Holidays no other reads.
- **`tsx`**: the stub, the certificate, the FGA store's and the database setup import the vendored `@poc/stub`, `@poc/fga` and `@poc/db`, so they run through `tsx`, as the `db:*` scripts do. `e2e/config.ts`, which Playwright's config reads, imports none of them: it names the certificate's files and the `HolidaysDatabase` link's properties itself, and `e2e/certificate.ts` and `e2e/database.ts` fail if `@poc/stub` or `@poc/db` disagree.
- It covers only what Isolation can do: Holidays hears no Events and publishes none, and framing in the Shell is checked by hand and on `qa`.

## The vendored `@poc/*` packages

Holidays depends on `@poc/frame`, `@poc/chrome`, `@poc/auth`, `@poc/ui`, `@poc/db`, `@poc/history`, `@poc/events` (for the `Sync finished` Event's shape, [ADR 0028](../../docs/adr/0028-an-external-app-announces-on-the-platforms-bus-with-shapes-from-poc-events.md)) and `@poc/fga` (to ask FGA, [FGA](#fga)), and, as a dev dependency, `@poc/stub` (for the [e2e](#e2e)), as `npm pack` tarballs in `vendor/`, referenced as `file:vendor/poc-<name>-0.1.0-<sha>.tgz`. All of them come from one platform commit (`PACKAGES` in `scripts/pack-poc.ts` lists them), whose full sha is in their names. They hold raw `.ts` and `.tsx` source with no build step: Vite inlines them, and the lockfile's integrity hashes pin them.

- **Never edit `vendor/` by hand**, and never install a `@poc/*` package another way. Re-vendor instead.
- **Styles:** the root imports `@poc/ui/globals.css`. Its `@source` lines are relative, so Tailwind finds the classes in the vendored `@poc/ui` and `@poc/chrome` under `node_modules/@poc/`, as well as Holidays' own.
- **`@poc/db`'s tools** for `db:types`, `@electric-sql/pglite`, `kysely-codegen` and `prettier`, are its dev dependencies, so Holidays lists them as its own.

### Re-vendoring

```sh
npm run vendor
```

It:

1. runs the platform's `npm run pack:poc` in the platform checkout (`POC_PLATFORM`, by default `../..`), which refuses a dirty tree, so commit there first;
2. replaces the tarballs in `vendor/` with the new ones;
3. rewrites the `file:vendor/…` specifiers in `package.json`, `@poc/stub`'s under `devDependencies`;
4. runs `npm install`, then `typecheck`, `lint`, `test` and `format:check`.

Commit `vendor/`, `package.json` and `package-lock.json` together. To vendor from another checkout, `POC_PLATFORM=/path/to/poc npm run vendor`.

Re-vendor when the platform raises the Contract floor above the Contract level you vendored, or when you want a newer `@poc/*`. The Shell–App contract changes only additively or by expand and contract ([ADR 0024](../../docs/adr/0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)), so a snapshot keeps working with the live Shell until then.
