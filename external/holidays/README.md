# Holidays

Holidays is the first **External App**: a React Router App the Shell frames at `/holidays`, built, checked and deployed on its own ([ADR 0025](../../docs/adr/0025-an-external-app-deploys-from-its-own-sst-app-and-rebuilds-the-platforms-links-from-ssm.md)). Only Administrators use the App, though every User may ask the Assistant or an External agent about Holidays ([Tool](#tool)). Administrators browse a Country’s Holidays by year, add, edit, Remove and restore Holidays by hand, Sync a year from HolidayAPI ([Sync](#sync)), and set each Country’s **Working week** ([Working weeks](#working-weeks)). Country-year snapshots and Working weeks are announced on the platform’s Bus from an outbox for Entities’, Account’s and Time’s Copies.

What every External App shares — setup, running it, database, outbox, checks and vendored `@poc/*` — is in [docs/external-apps.md](../../docs/external-apps.md): this README holds what is Holidays’ own.

## Behaviour and invariants

Routes live in `app/routes.ts` and loaders/actions read and write through `createHolidaysData` (`app/data/holidays.server.ts`). Countries come from `@poc/ui`’s 249 ISO 3166-1 codes rather than a table.

- **Synced vs manual Holidays**: editing a Synced Holiday marks it **Corrected** so later Syncs leave it alone; Removing a Synced Holiday prevents Sync from restoring it. Restoring an Added Holiday lifts its Remove; restoring a Synced Holiday hands it back to Sync, reverting to the last-Synced values (or Dropping it if HolidayAPI no longer lists it). Removed and Dropped Holidays are read-only; last write wins otherwise.
- **Sync concurrency**: only one Sync runs at a time across every year (enforced by a partial unique index on `syncs`). A run stuck past 15 minutes is marked failed (`stopped-responding`) when another starts.
- **Licence error banner**: while the latest finished Sync of any year was stopped by HolidayAPI (licence, quota or refused key), a non-dismissible banner shows on every page until a later Sync finishes (with or without failed Countries).
- **A year’s two views**: from `lg` a Country’s year shows its list and its calendar together. Narrower, a switch shows one, kept in the address as `?view=calendar` and on every link within the App (`app/lib/search.ts`). The Region filter’s “Nationwide only” (`region=nationwide`) leaves just those the whole Country keeps, while a Region shows them with its own. Each day on the calendar with Holidays can be pressed, so nothing depends on hovering. The switch keeps an open Holiday or form open, and from `lg` “Show calendar” closes it. The calendar shades the days outside the Country’s Working week.
- **Access**: only Administrators use Holidays (`gated: true`, `notifies: true` in the platform’s `apps` list, [ADR 0023](../../docs/adr/0023-external-apps-are-admitted-into-the-platforms-static-list-of-apps.md)), enforced by both the Shell and Holidays’ own `appGate`.

### Working weeks

A **Working week** is the days of the week a Country works (at least one). Holidays owns them; Entities and Time hold Copies ([ADR 0122](../../docs/adr/0122-holidays-keeps-each-countrys-working-week-and-entities-and-time-hold-copies.md)). Administrators set them by hand and undated, and any unlisted Country defaults to Monday to Friday. Sync never touches them and the licence-lapsed purge leaves them intact.

- A migration seeds the 13 Countries timeanddate.com lists with non-Monday–Friday weeks on every stage (excluding the UAE, which it lists as Monday to Friday).
- Removing a Country sets a `removed` flag rather than deleting it, so adding it back continues its History (reset to Monday to Friday). Each day toggle writes its target boolean rather than flipping, so stale pages don’t undo a colleague’s change.

## Tool

Every User may ask the Assistant or an **External agent** about Holidays while the App stays Administrators-only ([ADR 0093](../../docs/adr/0093-an-administrators-only-app-answers-every-user-through-a-relation-in-fga-and-a-lapsed-licence-deletes-the-conversations-that-carried-holidays.md), [ADR 0101](../../docs/adr/0101-external-agents-reach-every-apps-tools-through-one-mcp-gateway-that-swaps-their-token-at-auth0.md)). The tool gate asks `can_use_tools` on `app:holidays`, granted to every User by one fixed platform tuple; neither credential opens any other path.

**`find_holidays`** (`app/tools/`):

- Returns only active Holidays (never Removed, Dropped, Added/Corrected status, Sync metadata, or ids), bounded and ordered by Observed date where present.
- Caps Region names per Holiday so a full page fits the Shell’s size limit; multi-byte scripts can still exceed it, in which case the caller tells the model to narrow the search.
- Considers a year held only when the Country has at least one active Holiday in it, and adds a `note` when a search spans an unheld year so the model says “not held” rather than “there are none”.
- Includes a link to a Holiday’s page only when the caller holds `can_view` on `app:holidays` (an Administrator).
- Declares `carriesHolidays` so a lapsed licence deletes Conversations that read it ([Licence lapsed](#licence-lapsed)).

After changing the Tool, run `npx vitest run app/tools/committed.test.ts -u` and update `app/tools/examples.json`. Run by hand with `npm run tool` ([Running a Tool by hand](../../docs/development/local.md#running-a-tool-by-hand)):

```sh
npm run tool -- find_holidays '{"country":"CO","from":"2026-12-18"}' --as alice@example.com
```

On a stage, deploy the platform before Holidays so the credential’s public key and fixed tuple exist in SSM/FGA; redeploy Holidays once the MCP gateway’s public key is first published ([The Assistant’s Tools](../../docs/external-apps.md#the-assistants-tools)).

## Setup

Set up as [every External App is](../../docs/external-apps.md#setup), with slug `holidays`, SST app `poc-holidays`, deploy client `poc-holidays-deploy`, FGA client `holidays` (`FgaHolidaysClientId`, `FgaHolidaysClientSecret`), and dev port 5180. Beyond the shared resources, it declares `HolidaysSync` ([Sync](#sync)), `HolidaysOutboxSweep` ([Announcing Country-years](#announcing-country-years)), and one extra secret, `HolidayApiKey`.

### The HolidayAPI key

`HolidayApiKey` is our HolidayAPI key on the States & Provinces plan, linked to `HolidaysSync` alone so nothing else can call HolidayAPI. Set it with `--fallback` for personal stages, once for `qa`, and separately for production:

```sh
npx sst secret set HolidayApiKey <key> --fallback
```

`npm run secrets:set` reads it from `.env`’s `HOLIDAY_API_KEY`.

## Running it

[Shell mode](../../docs/external-apps.md#shell-mode) and [Isolation](../../docs/external-apps.md#isolation) run as for every External App, with these differences:

- **In Shell mode**, Sync invokes `HolidaysSync` locally via `sst dev` against HolidayAPI using the fallback `HolidayApiKey`, and announces on your stage’s Bus.
- **`npm run dev` won’t deploy without `HolidayApiKey`**, because `HolidaysSync` links it, even though Isolation never calls HolidayAPI: set the secret before the initial `npm run dev` that Isolation needs.
- **In Isolation**, Sync runs in-process against `app/sync/fake-source.ts` (invented fixtures except Colombia’s real 2026–2027 Holidays, 1.5 s per call). `app/lib/publisher.server.ts` drops outboxed Events in Isolation so stage Copies never receive fake-source data.

## `qa`

Set up as [every External App is](../../docs/external-apps.md#qa) (five shared secrets plus `HolidayApiKey` in `.env.qa`), deploying the platform first, then `npm run deploy:qa`. **After the first deploy**, an Administrator opens `/holidays/sync` on `qa` and Syncs the current year, then the next year.

## The database

Laid out as [every External App’s](../../docs/external-apps.md#the-database) (see `db/types.ts` and `db/migrations/`).

- **Empty seed**: the seed writes no Holidays and no Sync runs on any stage so reseeding never fights Sync or manual edits.
- **Role limits**: `holidays_app` deletes only from `outbox`; `history` is insert-only except during [Licence lapsed](#licence-lapsed) purge (which runs as the database owner).
- On deployed stages, `HolidaysSync` joins Holidays’ VPC/security group with RDS certificates.

## Sync

Sync’s core is `app/sync/sync.server.ts`, backed by HolidayAPI (`app/sync/holiday-api.ts`) on deployed stages and `app/sync/fake-source.ts` in Isolation.

- **HolidayAPI quirks and limits**: calls `/countries` once, then `/holidays` in batches of up to 10 Countries with `public=true&subdivisions=true` (ignoring HolidayAPI’s `UN` and `XK`). Error messages strip the request URL so `HolidayApiKey` is never logged. A batch failure retries one Country at a time; `429` retries twice (about 1 s, then 4 s) before stopping the run for licence/quota; `401` (bad key) and `402` (licence) stop the run immediately.
- **Region groupings**: UK groupings are expanded (`GB-EAW` → England & Wales, `GB-GBN` → Great Britain, `GB-UKM` → all four); any other Region absent from HolidayAPI’s `/countries` fails that Country’s transaction.
- **Lambda**: `HolidaysSync` (`infra/sync.ts`, `app/sync/lambda.ts`) is invoked asynchronously with retries disabled so a run never executes twice, with a 15-minute timeout. It links `HolidaysDatabase`, `HolidayApiKey`, and the platform’s `Bus` (`events:PutEvents` only), reaching HolidayAPI and the Bus through the platform’s NAT. If the site cannot invoke it, the run fails immediately.
- **Transactions and merging**: each Country merges in one transaction (Regions, Holidays, Changes by System, progress, and Country-year outbox entry on first merge or when a Holiday changed). Corrected and Added Holidays are never overwritten, though `synced_*` columns refresh without a Change.
- **Notification**: committing the run’s outcome outboxes `Sync finished` (deduped in Novu via the run’s ULID) for the Administrator who started it (`packages/inbox/subscriber/sync.ts`). No Notification is sent for `stopped-responding`, invoke failures, or Isolation runs.

## Announcing Country-years

Holidays announces each Country-year whole as one snapshot ([ADR 0055](../../docs/adr/0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md), [ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md), `@poc/events`’ [Country-year snapshots](../../packages/events/README.md#country-year-snapshots)) through `app/data/country-years.server.ts`:

- **Ordering**: each write locks and bumps its `country_years` row in the write’s transaction so downstream Copies (which apply only higher versions) never roll back.
- **Region mapping**: snapshots carry only active Holidays with Regions mapped from HolidayAPI’s older ISO 3166-2 codes to `@poc/ui`’s via `app/lib/snapshot-regions.ts`. A Holiday whose Regions have no mapping is omitted rather than published as nationwide.
- **Drains**: site writes (`writeThenDrain`, 2 s cap), `HolidaysSync`, migrator, and `HolidaysOutboxSweep` (daily while cluster can pause, every minute once it can’t).
- **Stage deploy order**: deploy receivers first (platform’s `AccountSubscriber`, Entities, Time), then Holidays, then `npm run announce`. Any snapshot published before a rule exists is lost.

### Exporting the seeds’ Holidays

Entities’ and Time’s seeds hold real Holidays for 11 Countries in their `db/seeded-holiday-country-years.ts`. When Entities’ `seeded-holiday-country-years.test.ts` says they no longer cover the next two years, export them again:

1. In [Shell mode](../../docs/external-apps.md#shell-mode), Sync every year to export on `/holidays/sync`, even one already held: a Sync in Isolation writes invented Holidays to the same local database. The page offers up to two years ahead.
2. Run `npm run export:country-years -- 2026 2029` with the first and last year. It reads the local database, writes both files, and writes neither if a Country-year isn’t Synced. Keep 2026, which tests use. A newly seeded Country goes in the script’s `countries` first.
3. Read the diff before committing. Look for moveable Holidays missing from the last year, as HolidayAPI may not have them all that far ahead, and for your own local edits: Added, Corrected and Removed Holidays are exported as they stand.

### Announcing Working weeks

Each Working week write outboxes `Working week added` or `Working week changed` ([`@poc/events`](../../packages/events/README.md#working-week-events)). Migration-seeded Working weeks are announced only by `npm run announce`. Deploy Holidays after the Apps that hold Copies: see [Time’s deploy order](../time/README.md#the-deploy-order) and [Moving the Working weeks to Holidays](../time/README.md#moving-the-working-weeks-to-holidays).

### Refilling the Copies

`npm run announce` (`db/announce-script.ts`, [ADR 0045](../../docs/adr/0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)) publishes `Holidays announced` for every Country-year at its current version and `Working week announced` for every Working week (removed ones included), 10 at a time, as `holidays_app`. It first backfills version 1 on any Country-year written without a `country_years` row. Run it [against a stage](../../docs/external-apps.md#running-a-script-against-a-stage) after initial deploys, after Working weeks are first seeded, or whenever a Copy is stale; it is safe to re-run and exits non-zero if any `PutEvents` batch fails.

## Maintenance

Honours Maintenance [as every External App does](../../docs/external-apps.md#maintenance): no new Sync can start while an already-running `HolidaysSync` Lambda finishes; `HolidaysOutboxSweep` skips its runs.

## Licence lapsed

HolidayAPI’s terms require deleting all Synced data if we don’t renew. `npm run purge` (`db/purge.ts`, [ADR 0030](../../docs/adr/0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md)) deletes in one transaction: every Holiday with a HolidayAPI uuid (including Corrected ones and their edits) plus all its History (the one exception to insert-only History), unused Regions, and every Sync run except the latest HolidayAPI-stopped one (so the licence banner stays up). Added Holidays, their History, and Working weeks stay.

In the same transaction, purge bumps every `country_years` version and outboxes a `Holidays changed` snapshot of what remains so Entities’ and Account’s Copies drop HolidayAPI’s Holidays too ([ADR 0056](../../docs/adr/0056-holidays-purge-reaches-entities-copy-by-announcing-each-country-year-again.md), [ADR 0063](../../docs/adr/0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md)). It must run as the database owner (refuses `holidays_app`), refuses while a Sync is running (past 15 minutes excluded), and prompts for `purge` (`-- --yes` skips).

1. **External agents first**: set `withoutHolidays` in the platform’s `infra/gateway.ts` and deploy so [the MCP gateway](../../packages/gateway/README.md#the-tools) stops exposing Holidays-carrying Tools. Remove it once the purges reach the Copies.
2. **On `qa` and production** (as the cluster’s master user via Session Manager, [Reaching a deployed cluster](../../docs/development/databases.md#reaching-a-deployed-cluster)):
   1. Read master credentials from `npx sst shell --stage <stage> -- printenv SST_RESOURCE_HolidaysCluster` (not `HolidaysDatabase`).
   2. Forward a port through the platform’s NAT instance and run purge under `sst shell` so it publishes snapshots to the Bus:

      ```sh
      PGHOST=localhost PGPORT=15432 PGDATABASE=holidays PGUSER=<username> PGPASSWORD=<password> PGSSLMODE=no-verify npx sst shell --stage <stage> -- npm run purge
      ```

   3. Verify `select count(*) from outbox` is `0` (otherwise wait for `HolidaysOutboxSweep` or run `npm run announce`), and verify `poc-entities-<stage>-EntitiesFailedEvents` and `poc-<stage>-AccountFailedEvents` both have `ApproximateNumberOfMessages` of `0` (re-run `npm run announce` if any snapshot landed in a failure queue).
3. **Locally**: each developer runs `npx sst shell -- npm run purge` (or `npm run db:reset`), and deletes Entities’ and Time’s exported HolidayAPI fixtures (`db/seeded-holiday-country-years.ts` in each) and their seeding.
4. **Assistant Conversations**: only _after_ purges have reached the Copies, run the platform’s [`npm run licence-lapsed`](../../packages/assistant/README.md#licence-lapsed) on every stage (dry run first).
5. **Backups**: Aurora automated backups expire after 35 days (production) / 1 day (`qa`); delete any manual RDS cluster snapshots (`describe-db-cluster-snapshots --snapshot-type manual`). See [the Assistant’s runbook](../../packages/assistant/README.md#licence-lapsed) for DynamoDB backup retention.
6. **Remove the key**: `npx sst secret remove HolidayApiKey --stage <stage>`.
7. **Confirmation**: if HolidayAPI asks, send written confirmation with purge dates and backup expiry dates.

## Checks

Run [every External App’s checks](../../docs/external-apps.md#checks) from `external/holidays/`. `app/sync/holiday-api.test.ts` stubs `fetch` with small hand-written bodies, never recorded responses.

### e2e

Runs as [every External App’s](../../docs/external-apps.md#e2e) does (Isolation only; hears and publishes no Events):

- **Servers**: stub at `https://localhost:5381`, Holidays at `http://holidays.poc.localhost:5380`.
- **FGA and database**: `holidays-e2e` (`alice` Administrator, `bob` not), `holidays_e2e` pre-Synced for 2026 in-process on the fake source with no delay. Only `sync.spec.ts` runs a Sync.
