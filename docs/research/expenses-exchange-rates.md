# Where could Expenses get exchange rates, and what do tax authorities accept?

Research for [Exchange-rate sources, and what tax authorities accept](https://github.com/recipher/poc/issues/1739), under [Expenses v1](https://github.com/recipher/poc/issues/1735). Checked on 2 January 2027.

"Read live" means I called the endpoint without an account that day. Points marked **Unconfirmed** have no primary source behind them, and "Inference" marks my reading rather than an authority's words.

## The answer in brief

- **None of the three tax authorities publishes a rate rule for a Worker's repaid expense.** I found none in HMRC's Employment Income Manual, the German wage-tax handbook (LStH 2026) or IRS Publication 463. What they say about neighbouring cases points one way: the rate of the day the cost was paid, from a reputable source, used consistently.
- **The Worker's actual card charge fits all three, by inference.** Germany comes closest to saying so: the card's foreign-currency fee counts as part of the cost of a hotel. In the UK, HMRC accepts the card statement's sterling figure for a _company_ card. The US has no statement on cards.
- **The ECB covers 29 currencies besides the euro**, daily, free, with history to 1999. It's the rate German wage tax names. It has no AED, SAR, TWD, ARS, CLP, COP, EGP, NGN, KES, PKR, VND or UAH.
- **HMRC covers 141 currencies**, monthly, free, with history to January 2021 through its current service. It has all of the ECB's, and 112 more besides the euro. One rate lasts a whole month, so it isn't the rate of the day.
- **The US Treasury's rates are quarterly**, so they're a poor basis for repaying people. They're a fallback at most.
- **Commercial APIs give about 165 to 220 currencies daily for about $10 to $100 a month** (Xe and OANDA cost more). They blend undisclosed or mixed sources, and none is named by a tax authority except OANDA and Xe, which the IRS lists as resources.
- **No official source publishes a rate for every calendar day.** The rule for weekends and holidays is ours to write, and no authority sets one for expenses.

A workable design, for [the currency ticket](https://github.com/recipher/poc/issues/1746) to decide: take the amount the Worker was charged, with evidence, where they have it. Otherwise use the ECB rate for the day they paid, or the last one before it. For a currency the ECB lacks, use HMRC's rate for that month. Keep the rate, its date and its source on the Expense.

## The sources side by side

| Source                   | Currencies                               | Published                                          | History                         | Format             | Cost and key                                    |
| ------------------------ | ---------------------------------------- | -------------------------------------------------- | ------------------------------- | ------------------ | ----------------------------------------------- |
| **ECB** reference rates  | 29, against the euro                     | TARGET working days, about 16:00 CET               | 4 January 1999                  | XML, CSV, SDMX API | Free, no key                                    |
| **Bundesbank**           | The ECB's, republished                   | Same day (16:02 on 31 December)                    | Not checked                     | CSV, SDMX API      | Free, no key                                    |
| **BMF** VAT rates        | The ECB's, as monthly averages           | First days of the next month                       | Yearly PDFs (2020 to 2026 seen) | PDF, and a dataset | Free                                            |
| **HMRC** monthly         | 141, against sterling                    | Before the month starts (January's on 23 December) | January 2021                    | CSV, XML, JSON     | Free; no key needed today, but now rate-limited |
| **HMRC** average, spot   | Averages: most; spot: major ones only    | Years to 31 March and 31 December                  | 2021                            | CSV, JSON          | As above                                        |
| **US Treasury**          | 165 lines by country, against the dollar | Quarterly, with amendments when a rate moves 10%   | 31 March 2001                   | JSON API           | Free, no key                                    |
| **IRS** yearly averages  | A short list, against the dollar         | Yearly                                             | Five years on the page          | Web page           | Free                                            |
| **Federal Reserve H.10** | Major ones, against the dollar           | Daily rates, released weekly on Mondays            | Not checked                     | Not checked        | Free                                            |
| **Commercial APIs**      | About 165 to 220                         | Daily to every minute                              | Mostly 1999 or earlier          | JSON               | See [below](#commercial-apis)                   |

### ECB

- **Coverage.** The daily file of 31 December 2026 [[E1](#sources)] holds 29 currencies: USD, JPY, CZK, DKK, GBP, HUF, PLN, RON, SEK, CHF, ISK, NOK, TRY, AUD, BRL, CAD, CNY, HKD, IDR, ILS, INR, KRW, MXN, MYR, NZD, PHP, SGD, THB and ZAR. The rouble has been suspended since 2 March 2022 [[D3](#sources)]. Requests to add or resume a currency "will be rejected without further investigation" [[E3](#sources)].
- **Timing.** Rates are set about 14:10 CET and published about 16:00 CET on every TARGET working day [[E2](#sources), [E3](#sources)]. There is none on weekends or TARGET closing days: the API gave 24 December and then 28 December 2026, with nothing for the days between [[E4](#sources)]. The closing days in 2027 are 1 January, Good Friday, Easter Monday, 1 May, and 25 and 26 December [[E6](#sources)].
- **Cross rates.** Every rate is against the euro. Dollars to sterling is our division of two published rates, so it's derived from the ECB's rates and not itself one of them.
- **Stability.** The ECB never changes a rate once the next business day's is out [[E3](#sources)]. A rate saved a business day later is final.
- **Terms.** Reuse is allowed if the ECB is cited and the figures aren't changed, and any modification must be stated. Where the information is in documents that are _sold_, buyers must be told it's free from the ECB [[E5](#sources)]. Whether that reaches a figure on an Expense in a paid product is **Unconfirmed**; crediting the ECB beside the rate is the easy way to cover it.
- **A warning.** The rates are "for information purposes only", and using them "for transaction purposes is strongly discouraged" [[E2](#sources)]. Inference: that is aimed at market trades, and German tax guidance names the same rates for converting pay. It offers no warranty or service level.

### Bundesbank and BMF

- The **Bundesbank** serves the ECB's rates as its own time series, with the ECB named as the source, plus monthly averages it works out itself [[D1](#sources)]. It adds no currencies over the ECB in the series checked, so it's a second route to the same numbers and not a second opinion.
- The **BMF** publishes monthly averages for VAT, as the law requires [[D2](#sources), [D3](#sources)]. They're the same monthly averages: November 2026's dollar is 1.1064 in both the BMF's table and the ECB's API [[D3](#sources), [E4](#sources)]. A month's average comes out only after the month ends, so it can't price an Expense claimed in the same month.

### HMRC

- **Coverage.** January 2027's file has 163 rows and 141 currency codes [[H1](#sources)]. They include every currency the ECB covers except sterling, which is the base, plus the euro and 112 others.
- **Timing.** Rates are published before the month they apply to, and last from its first day to its last [[H2](#sources)]. January 2027's were published on 23 December 2026 [[H1](#sources)].
- **Drift.** HMRC checks them weekly against commercial selling rates and amends one that is more than 5% out [[H2](#sources)]. So a rate can be up to about 5% from the market without being corrected, and can change mid-month. How an amendment appears in the files is **Unconfirmed**.
- **History.** The January 2021 file is there and December 2020's isn't [[H1](#sources)]. Older rates are on the National Archives site [[H3](#sources)].
- **Averages and spot rates** exist for years ending 31 March and 31 December only [[H1](#sources), [H4](#sources)].
- **Access.** The files and JSON answered without a key. But the Trade Tariff API that serves them has been rate-limited since September 2026, with higher limits through its developer portal [[H5](#sources)]. Search-result extracts of HMRC's news pages say unauthenticated traffic would be limited further in Q4 2026; the pages refused automated reading, so that is **Unconfirmed**. One fetch a month should sit inside any limit, but a key would need a sign-up by us.
- **Terms.** GOV.UK content is under the Open Government Licence, which allows commercial use with attribution [[H6](#sources)]. I didn't find a licence statement on the rate files themselves: **Unconfirmed**.

### US Treasury, IRS and Federal Reserve

- **Treasury Reporting Rates of Exchange** exist so that US agencies report on one basis. Treasury says they "are not current rates of exchange" [[U1](#sources)]. They're for the quarter's last business day, and amended when a rate moves 10%. The latest full set is 30 September 2026, with the next due on 11 January 2027. Its euro rate of 0.881 is about 7% from the ECB's of 31 December. That gap is the cost of a quarterly source.
- The data is free to copy and use commercially, with no account [[U2](#sources)].
- **IRS yearly averages** suit income spread over a year, not one receipt [[U3](#sources)]. 2026's weren't on the page yet.
- **Federal Reserve H.10** has daily noon buying rates in New York, released weekly [[U4](#sources)]. It arrives too late to price a cost on the day.

### Commercial APIs

Prices are the public monthly list prices on 2 January 2027, unless marked.

| Provider                 | Currencies       | Price                                                                                                      | History              | Worth knowing                                                                                                                                                                                                                             |
| ------------------------ | ---------------- | ---------------------------------------------------------------------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Open Exchange Rates**  | Over 200         | Free (1,000 requests, dollar base); $12; $47; $97 [[C1](#sources)]                                         | 1 January 1999       | End-of-day values by UTC day. Blends sources it doesn't disclose. No uptime guarantee on standard plans; says 99.9% so far [[C2](#sources), [C3](#sources)]                                                                               |
| **Xe**                   | Over 170         | $599, $1,799 or $4,499 a **year**, for 1, 5 or 10 entities [[C4](#sources)]                                | 1998                 | Central bank rates offered too. SOC 2 report. Limits the number of entities, which matters for many Accounts. The IRS lists xe.com as a resource                                                                                          |
| **OANDA**                | Over 200         | From $4,850 a **year** [[C5](#sources)]                                                                    | 32 years             | Rates from over 100 central banks, sold for audit use. The IRS lists oanda.com as a resource                                                                                                                                              |
| **ExchangeRate-API**     | 161 to 165       | Free (daily); $10; $30 [[C6](#sources)]                                                                    | Paid plans, 30 years | Storing allowed, redistribution not: "only … for your end purposes" [[C7](#sources)]. Whether showing a rate to an Account counts needs their word                                                                                        |
| **Fixer, currencylayer** | Over 170 (Fixer) | Free (100 calls a month on Fixer, non-commercial); $14.99; $59.99; $99.99 [[C8](#sources), [C9](#sources)] | 1999 (currencylayer) | Two products with the same paid prices                                                                                                                                                                                                    |
| **Frankfurter**          | 219              | Free, no key, open source, can be self-hosted [[C10](#sources)]                                            | 1948                 | Serves each official source separately (ECB, HMRC) or a blend of 138. **Blends can change later**, so its makers advise saving the rate, or using one official provider for tax work. No service level [[C10](#sources), [C11](#sources)] |

Open Exchange Rates' website terms bar "commercial or business purposes" for a "private consumer user" [[C12](#sources)]. Which agreement governs a paid business plan is **Unconfirmed**: its separate service agreement page returned 404.

## What the tax authorities accept

### United Kingdom

**No rule for a repaid expense, and wide tolerance elsewhere.**

- A repaid expense is exempt when the employee could have deducted it in full, which the employer satisfies itself of when paying [[K1](#sources)]. Nothing there mentions currency.
- **Any reputable rate.** HMRC says its closing rate "is not an 'official' rate and businesses may use other exchange rates for tax purposes" [[K2](#sources)]. Traders may use their bank's rate or HMRC's monthly rates, and staff only question one that "diverges markedly" from reputable sources [[K3](#sources)]. Companies' own rates are accepted if "used consistently" [[K4](#sources)].
- **The card's rate.** HMRC describes an employee buying something for $100 on a **company** credit card. The company normally records the sterling amount on the statement, "including any commission element" [[K4](#sources)]. Nothing equivalent covers the Worker's **own** card, so treating it the same is inference.
- **The date.** Pay in a foreign currency converts on the day it's due or paid, if earlier [[K5](#sources)]. Inference: for a cost, the day it was paid.
- **Don't carry over the pay rule on fees.** HMRC allows no deduction for the cost of converting _earnings_ [[K5](#sources)]. That is about the employee changing their wages, not about meeting a cost of the job.
- **VAT is stricter**, if an Account ever reclaims UK VAT on a foreign-currency invoice: the UK market selling rate at the time of supply, or HMRC's monthly rate, or another with HMRC's agreement [[K6](#sources)]. HMRC's VAT manual also allows the ECB's rate, if HMRC is notified [[K7](#sources)].
- HMRC's overseas scale rates are mostly set in local currency, dollars or euros [[K8](#sources)], so paying one needs a conversion too. The pages read don't say which rate to use.

### Germany

**The ECB is the named yardstick for pay, and the principle for a cost is the day it was paid.**

- **The ceiling is actual cost.** Repaid travel costs are tax-free only as far as they don't exceed what the employee could deduct [[G1](#sources)]. For incidental travel costs, that means the actual outlay, shown by documents the employer keeps with the payroll record [[G2](#sources)].
- **Card fees count.** The BMF's travel-cost letter names "die besondere Kreditkartengebühr bei Zahlungen in Fremdwährungen" (the special card fee for payments in foreign currencies) as part of the cost of a stay abroad [[G3](#sources), Rz. 117]. The federal government's own travel rules repay the card's foreign-use fee, "taking account of the card's conversion rate", and bank fees for cash withdrawals abroad [[G4](#sources)]. Those bind federal staff only, but show the card's rate being used.
- **The date.** The Federal Fiscal Court held that an amount received or paid in a foreign currency converts at the time it flows in or out [[G5](#sources)]. The case was about precious-metal deals, so applying it to an Expense is inference.
- **The source.** For **wages**, the measure is the ECB reference rate for the conversion date "soweit vorhanden" (where there is one), and payments convert at the ECB's monthly average [[G6](#sources)]. No text extends this to repaid expenses. Inference: an ECB rate is the safest default, daily or monthly.
- **VAT** uses the BMF's monthly averages, and the tax office may allow a daily rate proved by a bank notice [[D2](#sources)].

### United States

**Any posted rate, used consistently, for the day of payment.**

- The IRS "has no official exchange rate. Generally, it accepts any posted exchange rate that is used consistently" [[U3](#sources)].
- Use the rate "prevailing (i.e., the spot rate) when you receive, pay or accrue the item" [[U3](#sources)]. If there's more than one, use the one that "most properly reflects your income" [[U5](#sources)]. A single transaction takes that day's rate, and a yearly average suits income spread evenly [[U6](#sources)].
- The regulations define a spot rate as a fair market rate available to the public [[U7](#sources)]. A card network's rate would seem to fit, but the IRS doesn't say so: **Unconfirmed**.
- Under an accountable plan, anything paid beyond the substantiated expense must be returned, or it's taxable [[U8](#sources)]. A rate kinder than the real one could therefore leave a small taxable excess. No IRS text on conversion differences was found.
- Publication 463, on travel expenses, never mentions currency or exchange rates [[U9](#sources)].
- The federal government's own travel rules were rewritten in December 2025. Their part on miscellaneous expenses no longer names currency conversion fees [[U10](#sources)]. They never bound private employers.

### Compared

|                              | UK                                     | Germany                                              | US                                   |
| ---------------------------- | -------------------------------------- | ---------------------------------------------------- | ------------------------------------ |
| **Rule for repaid expenses** | None found                             | None found                                           | None found                           |
| **Nearest stated source**    | Any reputable one, consistently        | The ECB (for pay)                                    | Any posted one, consistently         |
| **Nearest stated date**      | Day due or paid (pay)                  | Day paid (case law), or that month's average (pay)   | Day paid                             |
| **Worker's own card rate**   | Inferred from the company-card example | Inferred; the card's foreign fee is expressly a cost | Not addressed                        |
| **Worker's card fee**        | Company-card example includes it       | Yes, for a stay abroad                               | Not addressed                        |
| **One monthly rate**         | Accepted for trading accounts and VAT  | Used for pay and VAT                                 | "Posted" and consistent, so arguable |

## Gaps in a source

### Weekends and holidays

- No authority says which rate to use for an expense on a day without one. The nearest is German VAT law for one-stop-shop returns, which takes the **next** published day [[D2](#sources)]. It covers only the last day of a tax period.
- The ECB skips weekends and TARGET closing days. Frankfurter falls back to the latest rate within 14 days and reports the real date [[C11](#sources)]. Open Exchange Rates returns the last value it published for each UTC day [[C2](#sources)].
- **The last rate before the day** can be used as soon as the Expense is entered. The next one can't always be: a cost met on 24 December would wait for the 28th if claimed on the 25th. Either is defensible if it never varies, which is what the UK and US texts ask for.
- A cost claimed on the day it's met, before about 16:00 CET, also has no rate for that day yet.

### Currencies a source lacks

- **ECB then HMRC** covers 141 currencies plus sterling for free, from two official publishers. The cost is a less exact rate, up to a month old, for the currencies the ECB lacks. Both must go through a shared currency: dirhams to euros is HMRC's AED rate divided into its own EUR rate. Don't mix one HMRC rate with one ECB rate.
- **A commercial API** covers almost everything daily with one rule, at a small cost, a key to keep and a source we can't explain to an auditor.
- **Frankfurter's official-source endpoints** give ECB and HMRC in one format, but add a volunteer-run service between us and two free feeds.
- Some currencies are missing everywhere useful or have several rates. HMRC's January file has no Iranian rial or Syrian pound [[H1](#sources)], while Treasury's has both [[U1](#sources)]. The IRS says to use the rate that fits the facts where there are several [[U3](#sources)]. Someone has to be able to enter a rate, or the charged amount, by hand.

### When a source is down

None of the official sources promises uptime. Fetching on a schedule and keeping every rate in our own database means an outage delays new rates but doesn't stop a claim. The ECB, HMRC (under the Open Government Licence), Treasury, ExchangeRate-API and Frankfurter all allow keeping the rates. I didn't establish that for Open Exchange Rates, Xe, OANDA, Fixer or currencylayer.

## Trade-offs

| Choice                          | For                                                                            | Against                                                                                       |
| ------------------------------- | ------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- |
| **What the Worker was charged** | Makes them whole; closest to "actual cost" in Germany and the US               | Needs a statement as evidence, which holds private data and arrives days later; none for cash |
| **ECB, by day**                 | Free, official, final after a day, named in German guidance, known to auditors | 29 currencies; no weekends; below what a card with a fee charges                              |
| **HMRC, by month**              | Free, official, 141 currencies, known before the month starts                  | Can drift about 5%; against sterling; access is tightening                                    |
| **US Treasury**                 | Free, official, wide                                                           | Quarterly, 7% out at this year's end                                                          |
| **Commercial API**              | Wide, daily, one rule                                                          | Cost, a key, undisclosed blends, licence limits on sharing                                    |

The ECB's rates sit at or near the market midpoint [[E3](#sources)], so a Worker whose card adds a fee or a margin is repaid a little less than they were charged. Who bears that is a choice for the Account, not a tax question.

## Points for the design

1. Keep on each Expense: the amount and currency met, the amount repaid, the rate, the rate's **own** date, its source, and whether it came from a source or the Worker's charge.
2. Fix the rate once. Later corrections upstream shouldn't move an approved Expense. When it's fixed is for [the currency ticket](https://github.com/recipher/poc/issues/1746).
3. "Consistent" is the word both HMRC and the IRS use. A Worker choosing whichever of the two rates is higher each time would weaken that. Using the charged amount whenever it's evidenced, and the published rate otherwise, is one rule applied consistently.
4. Limits and tax-free amounts set in another currency need the same conversion rule as the cost.
5. A scheduled fetch may need a new AWS resource to run it, which needs the user's go-ahead. A commercial API also needs a key kept as a secret.

## Unconfirmed

- Any express statement, in any of the three Countries, on the rate for a Worker's repaid expense, or on their **own** card's rate. I looked and found none; absence from what I read isn't proof. A tax adviser should confirm the German and US readings.
- How HMRC's mid-month amendments appear in its files, its current unauthenticated limits, and the licence on the rate files.
- The ECB's "documents that are sold" clause, as it applies to us.
- Open Exchange Rates' contract for paid plans, and the other providers' terms (Xe, OANDA, Fixer, currencylayer) on storing and showing rates.
- The text of section 289A ITEPA 2003 itself: legislation.gov.uk returned 503, so the UK exemption is from HMRC's manual.

## Sources

All read on 2 January 2027.

**ECB**

- **E1**: [daily reference rates, XML](https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml), read live.
- **E2**: [Euro foreign exchange reference rates](https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html).
- **E3**: [Framework for the euro foreign exchange reference rates](https://www.ecb.europa.eu/stats/pdf/exchange/Frameworkfortheeuroforeignexchangereferencerates.en.pdf), 23 June 2026, sections 2, 4, 5 and 6.
- **E4**: [Data Portal API, EXR dataset](https://data-api.ecb.europa.eu/service/data/EXR/D.GBP+USD.EUR.SP00.A?startPeriod=2026-12-18&format=csvdata&detail=dataonly), read live; `M.` in place of `D.` gives monthly averages.
- **E5**: [Disclaimer and copyright](https://www.ecb.europa.eu/services/using-our-site/disclaimer/html/index.en.html).
- **E6**: [ECB public holidays, with TARGET closing days](https://www.ecb.europa.eu/ecb/contacts/working-hours/html/index.en.html).

**Bundesbank, BMF and German tax**

- **D1**: Bundesbank API, [daily dollar](https://api.statistiken.bundesbank.de/rest/data/BBEX3/D.USD.EUR.BB.AC.000?startPeriod=2026-12-28&format=csv) and [monthly average](https://api.statistiken.bundesbank.de/rest/data/BBEX3/M.USD.EUR.BB.AC.A02?startPeriod=2026-10&format=csv), read live.
- **D2**: [§ 16 (6) UStG](https://www.gesetze-im-internet.de/ustg_1980/__16.html).
- **D3**: [BMF, Umsatzsteuer-Umrechnungskurse 2026](https://www.bundesfinanzministerium.de/Content/DE/Downloads/BMF_Schreiben/Steuerarten/Umsatzsteuer/Umsatzsteuer-Umrechnungskurse/2026-12-01-umsatzsteuer-umrechnungskurse-2026.pdf?__blob=publicationFile&v=4), to November 2026.
- **G1**: [§ 3 Nr. 16 EStG](https://www.gesetze-im-internet.de/estg/__3.html).
- **G2**: [R 9.8 LStR, in LStH 2026](https://amtliche-handbuecher.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/4-Ueberschuss-d-Einnahmen-ueber-die-Werbungsk-8-9a/Paragraf-9/r-9-8.html).
- **G3**: [BMF letter of 25 November 2020 on travel costs, in LStH 2026, Anhang 25 III](https://lsth.bundesfinanzministerium.de/lsth/2026/B-Anhaenge/Anhang-25/III/anhang-25-III.html), Rz. 117.
- **G4**: [BRKGVwV](https://www.verwaltungsvorschriften-im-internet.de/bsvwvbund_01062005_D630201171.htm), 10.1.2.
- **G5**: [BFH, 23 April 2021, IX R 20/19](https://www.bundesfinanzhof.de/en/entscheidungen/entscheidungen-online/decision-detail/STRE202110143/), headnote 3.
- **G6**: LStH 2026, [§ 8, "Ausländische Währung"](https://amtliche-handbuecher.bundesfinanzministerium.de/lsth/2026/A-Einkommensteuergesetz/II-Einkommen-2-24b/4-Ueberschuss-d-Einnahmen-ueber-die-Werbungsk-8-9a/Paragraf-8/paragraf-8.html) and [Anhang 12 IV](https://lsth.bundesfinanzministerium.de/lsth/2026/B-Anhaenge/Anhang-12/lV/inhalt.html), citing BFH, 3 December 2009.

**HMRC**

- **H1**: [monthly rates for January 2027, CSV](https://www.trade-tariff.service.gov.uk/api/v2/exchange_rates/files/monthly_csv_2027-1.csv) and [JSON](https://www.trade-tariff.service.gov.uk/uk/api/exchange_rates/2027-1?filter%5Btype%5D=monthly), read live; also the 2021-1 file, and `average_csv_2026-12` and `spot_csv_2026-12`.
- **H2**: [Customs valuation: exchange rates](https://www.gov.uk/guidance/customs-valuation/exchange-rates).
- **H3**: [Exchange rates from HMRC in CSV and XML format](https://www.gov.uk/government/collections/exchange-rates-for-customs-and-vat), withdrawn 20 October 2023.
- **H4**: see K2.
- **H5**: [Trade Tariff API documentation](https://api.trade-tariff.service.gov.uk/).
- **H6**: [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
- **K1**: [EIM30210](https://www.gov.uk/hmrc-internal-manuals/employment-income-manual/eim30210).
- **K2**: [BIM39505](https://www.gov.uk/hmrc-internal-manuals/business-income-manual/bim39505).
- **K3**: [BIM39515](https://www.gov.uk/hmrc-internal-manuals/business-income-manual/bim39515).
- **K4**: [CFM12070](https://www.gov.uk/hmrc-internal-manuals/corporate-finance-manual/cfm12070).
- **K5**: [EIM40033](https://www.gov.uk/hmrc-internal-manuals/employment-income-manual/eim40033).
- **K6**: [VAT Notice 700, 7.6](https://www.gov.uk/guidance/vat-guide-notice-700).
- **K7**: [VATVAL09500](https://www.gov.uk/hmrc-internal-manuals/vat-valuation/vatval09500).
- **K8**: [EIM05255](https://www.gov.uk/hmrc-internal-manuals/employment-income-manual/eim05255).

**United States**

- **U1**: [Treasury Reporting Rates of Exchange](https://fiscaldata.treasury.gov/datasets/treasury-reporting-rates-exchange/treasury-reporting-rates-of-exchange), and its [API](https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v1/accounting/od/rates_of_exchange), read live.
- **U2**: [About Fiscal Data: licensing](https://fiscaldata.treasury.gov/about-us/) and [API documentation](https://fiscaldata.treasury.gov/api-documentation/).
- **U3**: [IRS, yearly average currency exchange rates](https://www.irs.gov/individuals/international-taxpayers/yearly-average-currency-exchange-rates).
- **U4**: [Federal Reserve, about the H.10](https://www.federalreserve.gov/releases/h10/about.htm).
- **U5**: [IRS, foreign currency and currency exchange rates](https://www.irs.gov/individuals/international-taxpayers/foreign-currency-and-currency-exchange-rates).
- **U6**: [IRS, international individual tax FAQs](https://www.irs.gov/individuals/international-taxpayers/frequently-asked-questions-about-international-individual-tax-matters).
- **U7**: [26 CFR 1.988-1(d)](https://www.ecfr.gov/current/title-26/section-1.988-1).
- **U8**: [26 CFR 1.62-2(c) and (f)](https://www.ecfr.gov/current/title-26/section-1.62-2).
- **U9**: [Publication 463 (2025)](https://www.irs.gov/pub/irs-pdf/p463.pdf), text searched for "currency" and "exchange rate".
- **U10**: [41 CFR part 301-12](https://www.ecfr.gov/current/title-41/part-301-12), as of 1 December 2026; FTR Case 2025-05, 90 FR 56893.

**Commercial providers**

- **C1**: [Open Exchange Rates, pricing](https://openexchangerates.org/signup).
- **C2**: [Open Exchange Rates, historical endpoint](https://docs.openexchangerates.org/reference/historical-json).
- **C3**: [Open Exchange Rates, FAQ](https://openexchangerates.org/faq).
- **C4**: [Xe Rates API](https://www.xe.com/xecurrencydata/).
- **C5**: [OANDA Exchange Rates API](https://www.oanda.com/foreign-exchange-data-services/en/exchange-rates-api/).
- **C6**: [ExchangeRate-API](https://www.exchangerate-api.com/).
- **C7**: [ExchangeRate-API, terms](https://www.exchangerate-api.com/terms).
- **C8**: [Fixer, pricing](https://fixer.io/pricing) and [documentation](https://fixer.io/documentation).
- **C9**: [currencylayer, pricing](https://currencylayer.com/pricing).
- **C10**: [Frankfurter](https://frankfurter.dev/).
- **C11**: [Frankfurter, methodology](https://frankfurter.dev/methodology/).
- **C12**: [Open Exchange Rates, terms](https://openexchangerates.org/terms).
