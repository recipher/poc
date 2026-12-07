# What does our HolidayAPI licence give us?

Research for [What does our HolidayAPI licence give us?](https://github.com/recipher/poc/issues/252), a ticket on [Holidays v1: the way to a spec](https://github.com/recipher/poc/issues/251). Read on 2026-12-07.

**No API key was available** (none in the environment or `external/holidays/.env`), so no probe calls were made. Everything below comes from HolidayAPI's own pages and its official client libraries. Claims marked **unverified** need a probe call with our key.

## Sources

- [Docs](https://holidayapi.com/docs): endpoints, parameters, response fields, status codes.
- [Pricing](https://holidayapi.com/pricing): plans, quota, years.
- [FAQ](https://holidayapi.com/faq): free plan, storage, updates.
- [Terms of Service](https://holidayapi.com/terms) (last updated 2022-12-26).
- [Understanding countries and subdivisions](https://holidayapi.com/guides/understanding-countries-and-subdivisions) (guide).
- [Countries list](https://holidayapi.com/countries).
- Official Node client [`holidayapi/holidayapi-node`](https://github.com/holidayapi/holidayapi-node): `src/types.ts`, `tests/holidayapi.test.ts`, `README.md`. The PHP client [`holidayapi/holidayapi-php`](https://github.com/holidayapi/holidayapi-php) has the same README examples.

## Plans (we don't know which one we hold)

|                                                         | Free                                                                                            | Countries                                                                         | States & Provinces               |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | -------------------------------- |
| Price                                                   | $0                                                                                              | $249/year                                                                         | $399/year                        |
| Years                                                   | **last year only** (FAQ: "Build and test your integration against last year's holidays (2025)") | 1 to 2050+                                                                        | 1 to 2050+                       |
| Country holidays (about 250 countries)                  | yes                                                                                             | yes                                                                               | yes                              |
| Region holidays (`subdivisions`, ISO 3166-2 `country=`) | no (unverified, but the docs gate both on States & Provinces)                                   | **no**                                                                            | yes (3,680 states and provinces) |
| Monthly quota                                           | not stated (**unverified**)                                                                     | 1,000,000                                                                         | 1,000,000                        |
| Velocity limit                                          | not stated                                                                                      | none ("Plans are limited to monthly requests with no additional velocity limits") | none                             |
| Storage                                                 | 24 hours                                                                                        | while subscribed                                                                  | while subscribed                 |
| Commercial use                                          | not stated                                                                                      | included                                                                          | included                         |

Sources: [Pricing](https://holidayapi.com/pricing), [FAQ](https://holidayapi.com/faq), [Docs](https://holidayapi.com/docs) (`country`: "For states / provinces (with our States & Provinces plan), ISO 3166-2 format"; `subdivisions`: "Available on our States & Provinces plan").

**Holidays v1 needs the States & Provinces plan.** Only that plan gives Region holidays, and only a paid plan gives the current or a future year, or lets us keep data longer than 24 hours.

## 1. Years, rate limits, quota

- **Years**: paid plans cover "years 1-2050+" ([Pricing](https://holidayapi.com/pricing)); "Paid plans cover every year, past and future" ([FAQ](https://holidayapi.com/faq)). The free plan covers last year only. `year` is a required parameter, one 4-digit year per call ([Docs](https://holidayapi.com/docs)).
- **Quota**: "1,000,000 requests per month. Access our API as fast as you want, whenever you want", listed under "All Holiday API Plans Include". The quota resets on the 1st of each month at midnight UTC ([Pricing](https://holidayapi.com/pricing)). The free plan's quota isn't published.
- **Rate limit**: no per-second or per-minute limit. Going over the monthly quota returns `429` ([Docs](https://holidayapi.com/docs)). Usage comes back in each response body, not in headers, as `requests: { used, available, resets }`.
- **Other status codes**: `400` bad parameters, `401` bad key, `402` "upgrade required or account delinquent" (likely what a free key gets for a disallowed year or `subdivisions`; **unverified**), `403` non-HTTPS, `500` server error ([Docs](https://holidayapi.com/docs)).

## 2. Countries endpoint

`GET /v1/countries?key=…` returns **every** country in one call, unless `country=` narrows it ([Docs](https://holidayapi.com/docs)). Each country has:

- `code` (ISO 3166-1 alpha-2), `name`, `codes { alpha-2, alpha-3, numeric }`, `languages[]`, `currencies[]`, `flag` (URL), `weekend[]`;
- `subdivisions[]`, each with `code` (ISO 3166-2, e.g. `ST-P`), `name` (e.g. `Príncipe`) and `languages[]`.

Sources: [Docs](https://holidayapi.com/docs) and the Node client's `CountriesResponse` type and test fixture. Optional: `public` returns only countries that have public holidays, and `search` matches names (2 characters minimum).

**Not all ISO 3166-2 subdivisions are listed.** The set is HolidayAPI's own. The [Countries list](https://holidayapi.com/countries) gives the United Kingdom 7 Regions: `GB-ENG` England, `GB-SCT` Scotland, `GB-WLS` Wales, `GB-NIR` Northern Ireland, plus the groupings `GB-EAW` England and Wales, `GB-GBN` Great Britain and `GB-UKM` United Kingdom. ISO 3166-2:GB has around 200 codes, mostly counties and unitary authorities. Afghanistan lists all 34 provinces. Nothing says how the set is chosen, and the subdivision `name` carries no type (the "(Country)" or "(Nation)" labels appear on the website only). Whether `/countries` returns `subdivisions` on the Countries or free plan is **unverified**.

## 3. Holidays endpoint

`GET /v1/holidays?key=…&country=…&year=…` ([Docs](https://holidayapi.com/docs)).

**Fields of a holiday**, from the [Docs](https://holidayapi.com/docs) and the Node client's `HolidaysResponse`:

| Field                     | Meaning                                                                                                                                           |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                    | Name, in English unless `language=` says otherwise                                                                                                |
| `date`                    | The date it falls on (`YYYY-MM-DD`)                                                                                                               |
| `observed`                | The day off, which can differ when `date` falls on a weekend                                                                                      |
| `public`                  | Boolean: a public holiday, or only an observance                                                                                                  |
| `country`                 | "ISO code for the country, state or province that the holiday is for": alpha-2 for a country, ISO 3166-2 for a subdivision                        |
| `uuid`                    | "Unique identifier for the holiday." (e.g. `88268759-9b90-468c-804f-b729b8418e7c`)                                                                |
| `weekday`                 | `{ date: { name, numeric }, observed: { name, numeric } }`                                                                                        |
| `subdivisions` (optional) | `string[]`: "List of applicable subdivisions when using the subdivisions request parameter. Empty array denotes all subdivisions are applicable." |

- **Public only**: yes. `public=true` means "Return only public holidays" ([Docs](https://holidayapi.com/docs)). The FAQ defines a public holiday as a day off set by law or government, and an observance as a day marked but not taken off.
- **Substitute days**: "Some countries add substitute holidays as separate entries" ([FAQ](https://holidayapi.com/faq)). So one country-year can hold both a holiday with its `observed` date and a separate substitute holiday.
- **How a holiday names its Regions**: two ways.
  1. Call with a Region's ISO 3166-2 code as `country` (e.g. `country=GB-SCT`). The holidays are that Region's, and each holiday's `country` is presumably the Region code (**unverified**).
  2. Call with `country=US&subdivisions=true`. This returns nationwide and regional holidays together. Each holiday lists its Regions in `subdivisions[]`, and `[]` means nationwide. The guide warns that "the response can include duplicate holidays, each keyed to its subdivision(s)". Whether the `subdivisions[]` entries are ISO 3166-2 codes (`US-CA`) or names (`California`) is **unverified**: the docs, the guide and the client types say only `string[]`.
- **Other parameters**: `month`, `day`, `search` (5 characters minimum), `language`, `previous`/`upcoming`, `format` (json, csv, tsv, xml, yaml, php), `pretty`. `country` "Accepts up to 10 comma separated values" (the PHP and Node READMEs show `country: 'US,GB,NZ'`).

## 4. Is a holiday's uuid stable?

**Not documented.** The docs say only "Unique identifier for the holiday". Neither the docs, the FAQ, the guide, the terms nor the client libraries say whether a uuid:

- is the same on repeated calls for the same year;
- survives HolidayAPI correcting the holiday (data "is updated once a change is verified … changes go live shortly after", [FAQ](https://holidayapi.com/faq));
- is per occurrence (2026 Christmas and 2027 Christmas differ) or per recurring holiday (both share one);
- is shared by the duplicates that `subdivisions=true` returns for different Regions.

The name "uuid" and its UUIDv4 shape suggest a stored row id, and so stability across calls, but that is inference. **Sync shouldn't rely on it until probed.** Probe plan (a handful of calls): fetch `country=GB&year=<Y>&public=true&subdivisions=true` twice and compare uuids; fetch `year=<Y+1>` and see whether "Christmas Day" keeps its uuid; check a holiday that applies to several Regions for duplicates and their uuids. A safe fallback match key for Sync is (Country, year, source uuid), backed up by (Country, Region set, name, date).

## 5. Calls and time for a whole-world Sync of one year

States & Provinces plan, `public=true`:

| Approach                                                       | Calls                                                                                      |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `/countries` once, for the list of Countries and Regions       | 1                                                                                          |
| A: one call per Country with `subdivisions=true`               | about 250                                                                                  |
| A′: as A, batching 10 Countries per call                       | about 25 (**unverified** that `subdivisions=true` combines with comma-separated countries) |
| B: one call per Country plus one per Region, no `subdivisions` | about 250 + 3,680 ≈ 3,930                                                                  |

Even B uses under 0.4% of the 1,000,000 monthly quota, so the quota doesn't constrain Sync. Re-running a year, or Syncing several years, is cheap.

**Time**: no velocity limit, so time is round-trip latency. Assuming 200–500 ms a call (**unverified**; our Lambda in `eu-west-2` calling HolidayAPI), A takes about 1–2 minutes sequentially and B about 15–30 minutes, or about 1–3 minutes with around 10 calls in flight. A fits in one Lambda invocation (15-minute cap). B does too if run concurrently. Response size per Country with `subdivisions=true` (US, India and Germany are large) is unknown.

On the Countries plan, only Country-level calls are possible: 1 + about 250 calls (or about 26 batched), with no Region holidays.

## 6. Storing and editing the data

- **Storing**: allowed. "Storage on your servers (disk storage, in-memory caching, et cetera) is acceptable use with the following limitations": free accounts "may only persist data for 24 hours"; paid accounts may keep it "for as long as their subscription is active" ([Terms](https://holidayapi.com/terms), [FAQ](https://holidayapi.com/faq), [Pricing](https://holidayapi.com/pricing): "With an active subscription, store whatever you want").
- **On non-renewal**: "you agree to delete all data obtained from the Service", and they may ask for written confirmation ([Terms](https://holidayapi.com/terms)). So Holidays must be able to purge every Synced Holiday. Hand-added Holidays aren't data "obtained from the Service", but a Synced Holiday later renamed or redated by hand probably still is.
- **Editing**: the Terms don't address modifying, deriving from, or showing the data to end users. Nothing prohibits it. The prohibited uses are unlawful use, infringing their IP, and scraping or crawling. There is no explicit licence grant either. The Terms say only that the agreement "does not transfer to you any intellectual property".
- **Accuracy**: "as is"; no warranty of accuracy ([Terms](https://holidayapi.com/terms)). The FAQ recommends periodically refreshing stored copies, because corrections go live without a release schedule.

## Unverified (needs our key or HolidayAPI support)

1. Which plan we hold. Everything above assumes States & Provinces; Countries has no Region holidays, and free has last year only.
2. uuid stability: across calls, across corrections, across years, and across Region duplicates.
3. The format of a holiday's `subdivisions[]` entries: codes or names.
4. Whether `subdivisions=true` works with comma-separated countries.
5. Whether `/countries` returns `subdivisions` below the States & Provinces plan.
6. Real latency and response sizes.
7. The free plan's monthly quota, and which status code it returns for a disallowed year.
