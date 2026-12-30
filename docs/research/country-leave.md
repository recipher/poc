# Which Countries' statutory leave can Time's Policies hold?

<!-- templates: counts -->

Of the 155 Countries researched, **152 have a Country template**: 125 hold the law’s main rules for a full-time Worker as they are, and 27 only with a workaround. **3 aren’t offered**: Kosovo, North Korea and Vatican City.

<!-- /templates -->

No Country with an ordinary private sector is out of reach. A **Country template** is what Time suggests for a Country Policy, in force for nobody until an Administrator adopts it ([ADR 0120](../adr/0120-a-country-template-is-adopted-by-an-administrator-and-never-changes-a-policy.md)).

This is product research from 28 and 30 December 2026, not legal advice. Nobody has reviewed it legally, and most entries haven't been read twice. It's in three places:

- **The templates**, one file a Country in `external/time/app/lib/country-templates/countries/`: what a Policy adopted from one sets, its sources, what Time can't hold and what to do for each Worker. What a template says is what stands.
- **The research**, [`country-leave.json`](country-leave.json), one entry per Country: the evidence the templates were written from, and what they don't hold, such as differences between Regions (`regionalVariation`), other statutory leave (`otherLeave`), recent changes and everything left unverified.
- **This report**. Its counts and tables, each between two comments that mark it, are written by `npm run templates:report` in `external/time`, and a test there fails while they're out of date. The rest is written by hand.

It replaces the gap list in [`time-policy-coverage.md`](time-policy-coverage.md), which was written before Accrual, Steps, Leave years per Worker, Occasions and Rolling periods shipped.

## What was asked

- **Countries**: South America, Europe and Asia, with the USA, Canada, the Dominican Republic, Australia, New Zealand and South Africa. Then, two days later, 41 more: 27 in Africa, 12 in Central America and the Caribbean, Gibraltar and the Isle of Man. Puerto Rico, Gibraltar and the Isle of Man have their own codes in the platform’s list, so each has a Country template from its own law, not the US’s or the UK’s.
- **Types**: annual leave, sickness, maternity, paternity, bereavement and marriage. Other statutory leave is only noted, in the JSON.
- **The bar**: the national statutory minimum for a full-time, private-sector adult with a permanent contract. Pay and collective agreements are left out. An approximation never gives less than the law, as long as an Administrator makes the changes for each Worker that a workaround asks for.
- **The date**: the law as it stands on 1 January 2027.

The grades are for the whole Country, judged on its core rules. Rules for smaller groups, such as disabled Workers, minors or a complicated birth, are in the JSON as `edge` gaps, and need something done for each Worker everywhere: a Yearly addition where it’s the same every Leave year, or an Adjustment for a one-off.

## What was built for them

The first two of these were needed for 31 Countries' grades, and brought several of the workarounds closer to the law.

1. **Calendar days for every way of counting**, with a choice of which days count: every day; every day except Holidays; or every day except Holidays and the weekly rest day. Before, calendar days worked only per Occasion, and counted every day. Converting to Working days isn't a safe stand-in: 28 calendar days go further than 20 Working days for someone who books only Mondays to Fridays. Nor is converting a six-day week to five: Finland's Labour Council found it unlawful wherever it shortens anyone's leave (TN 1497-24), and Uruguay's Decreto 497/978 says Saturdays must be counted.
2. **The whole first year for joiners**, as a choice on a Type counted per Leave year. Norway and Sweden give joiners all 25 days.
3. **An Allowance that scales above 100%** for Workers with more days than the Full-time week. It changes no Country's grade, as the bar is a full-time Worker, but without it six-day Workers get too little wherever the template is for five days, such as Germany (24 against 20) and South Africa (18 against 15).

The Countries whose Annual leave uses each:

<!-- templates: counting -->

| Annual leave                                                     | Countries                                                                                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| In calendar days, counting every day                             | Algeria, Andorra, Argentina, Bangladesh, Brazil, Ecuador, El Salvador, Myanmar, Peru, Spain, Sudan, Tanzania, Togo, United Arab Emirates, Zimbabwe                                                                                                                                                                                          |
| In calendar days, counting every day except Holidays             | Azerbaijan, Bahrain, Belarus, Estonia, Eswatini, Haiti, Iraq, Israel, Kazakhstan, Kyrgyzstan, Latvia, Maldives, Moldova, Mozambique, Nicaragua, Oman, Pakistan, Palestine, Panama, Qatar, Russia, Tajikistan, Turkmenistan, Ukraine, Uzbekistan, Yemen                                                                                      |
| In calendar days, counting every day except Holidays and Sundays | Benin, Cameroon, Congo - Kinshasa, Costa Rica, Côte d’Ivoire, Finland, France, Gabon, Guyana, Monaco, Norway, Paraguay, Senegal, Suriname, Tunisia, Turkey, Uruguay                                                                                                                                                                         |
| The whole first year for joiners                                 | Argentina, Bosnia and Herzegovina, Croatia, Germany, North Macedonia, Norway, Sweden                                                                                                                                                                                                                                                        |
| Scaled above 100% for more days than the Full-time week          | Armenia, Australia, Austria, Bahamas, Barbados, Belgium, Canada, Croatia, Cyprus, Czechia, Germany, Gibraltar, Greece, Hungary, Iceland, Ireland, Isle of Man, Italy, Jamaica, Liechtenstein, Lithuania, Malawi, Malta, Montenegro, Namibia, Netherlands, Poland, San Marino, Serbia, Slovakia, Slovenia, South Africa, Sweden, Switzerland |

<!-- /templates -->

## Countries that need a workaround

Four causes account for most of these: leave earned in one year and taken in the next; more leave for age, children or earlier employers; leave earned by days worked; and one amount shared by several Types. Each would need personal data, hours worked or shared Balances, for a few Countries each, so none is worth building for now.

Each row is the first thing the Country's template says it can't hold. The template has the rest, and what to do for each Worker.

<!-- templates: workarounds -->

| Country       | What Time can’t hold, and what the template does                                                                                                                                                                             |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Afghanistan   | Marriage, a death and a birth share 10 days a year. Here each Type has its own 10, which gives more than the law.                                                                                                            |
| Azerbaijan    | Time can’t give an amount by job within one Policy, so everyone has the managers’ and specialists’ 30 days.                                                                                                                  |
| Bangladesh    | Annual leave is earned by days worked. Everyone has a flat 18 here, the most the rate gives.                                                                                                                                 |
| Belgium       | Annual leave is earned in one calendar year and taken in the next. Here a Worker can take it in the year they earn it, sooner than the law asks.                                                                             |
| Finland       | Annual leave is earned from April to March and taken from the next summer. Here a Worker can take it as they earn it, sooner than the law asks.                                                                              |
| Greece        | The 25 days come after 10 years with this employer or 12 with any. Time counts one length of service, so the years elsewhere go into the Service date less 2.                                                                |
| Hong Kong     | Paid sickness days stop at 120. Here up to 120 carry over and the year’s 48 come on top.                                                                                                                                     |
| Hungary       | Extra days by age: 1 at 25, 2 at 28, 3 at 31, 4 at 33, 5 at 35, 6 at 37, 7 at 39, 8 at 41, 9 at 43 and 10 at 45. Here everyone has 10.                                                                                       |
| Iceland       | Annual leave is earned from May to April and taken in the next year. Here a Worker can take it as they earn it, sooner than the law asks.                                                                                    |
| India         | Annual leave is earned by days worked, by those who work 180 days in the year. Everyone has a flat 15 here, and nobody waits.                                                                                                |
| Indonesia     | Every 5 years’ service brings 30 calendar days of long-service leave, in place of that year’s annual leave. It isn’t here: give it a Type of its own, counted per Occasion.                                                  |
| Ireland       | The law’s year for annual leave starts on 1 April, and sick leave’s on 1 January. Time has one Leave year, and here it’s sick leave’s. Ask counsel whether annual leave still meets the law.                                 |
| Malta         | Each Holiday on a Saturday or Sunday adds a day of annual leave. Change the Allowance each December for the year to come: 192 hours and 8 for each.                                                                          |
| Monaco        | Annual leave is earned from May to April and taken in the next year. Here a Worker can take it as they earn it, sooner than the law asks.                                                                                    |
| Namibia       | Sick leave runs over 36 months, longer than Time can count. Here someone could have 90 days in that time, not 30.                                                                                                            |
| Nepal         | Home leave is earned by time worked. Everyone has a flat 18.5 here, the most the rate gives.                                                                                                                                 |
| Pakistan      | The law counts a year of Sickness by the calendar year, whatever the Leave year. Here it’s by the Leave year, so someone off sick before 1 January may need those days added back, below.                                    |
| Portugal      | A joiner is due 2 days a month, and Time gives a share of 22.                                                                                                                                                                |
| San Marino    | Annual, bereavement and marriage leave are one sector’s agreement, not the law. Confirm them with local counsel for yours.                                                                                                   |
| Sierra Leone  | The Act gives Annual leave every year without saying how many days (s.71), so here it’s recorded and not counted. Change it to count the days your trade’s agreement or your contracts give.                                 |
| Slovakia      | The fifth week goes by age and children. Here everyone has it.                                                                                                                                                               |
| South Africa  | Sick leave runs over 36 months, longer than Time can count. Here someone could have 90 days in that time, not 30.                                                                                                            |
| Sri Lanka     | Annual leave is earned in one year and taken in the next. The second year’s is 14, 10, 7 or 4 days by the quarter somebody joined. Here a joiner has a share at once and 14 from the first 1 January, sooner and never less. |
| Suriname      | Annual leave is earned in one calendar year and taken in the next. Here it can be taken as soon as it’s earned, month by month.                                                                                              |
| Tanzania      | Sick leave runs over 36 months, longer than Time can count. Here someone could have 378 days in that time, not 126.                                                                                                          |
| United States | The law gives one 12 weeks for illness, a birth and family care together. Here each Type has its own.                                                                                                                        |
| Uruguay       | Annual leave is earned in one calendar year and taken in the next. Here it can be taken as soon as it’s earned, month by month, and never lapses.                                                                            |

<!-- /templates -->

## Sickness: what is counted

A template counts sickness only by a limit read in a statute or on an official page. Where one doesn't, the reason is in the JSON; where no statute was read for a Country, the reason says so or rests on the first pass. There, `sicknessLimit` holds each finding with its sources and the date, and `decided.sicknessPolicy` says what the template was to set. Kosovo's limit is there too, though it has no template.

A limit is counted only where the law gives a number of days, weeks or months of leave over a year or another stated period. What an employer or insurer pays, how long a job is protected, and an amount for each illness aren't limits on the leave.

Four rules settle what the sources leave open, each giving a Worker no less than the law:

- **Days with no kind named** are counted as Working days, not pro-rated by Working pattern. 19 of the laws counted don't say whether Holidays and rest days count (`unstated` in the JSON). An employer who reads them as calendar days, as most would for Oman's 182 or Syria's 180, sets that instead.
- **Joiners get the whole first year**, unless the law gives them a share, as Hungary, Malta and Nepal do. A Waiting period is earned from the Start date, except New Zealand's.
- **More days for a hospital stay** (Brunei, Jordan, Malaysia and Singapore) are given to everyone, as Time can't tell the stays apart. An Administrator who wants the count exact sets the smaller amount and adds an Adjustment.
- **A law's year that isn't the Policy's Leave year** needs an Adjustment when the law's year turns: Bangladesh, Macau, Malaysia, Pakistan and Sri Lanka.

"By law" and "Over" are the law in brief. The Waiting period is the template's own, and may be shorter than the law's.

<!-- templates: sickness -->

**49 templates count sickness. The other 103 record it without counting it.**

| Country              | By law                                                        | Over                                     | Waiting period | The template counts                                                                       |
| -------------------- | ------------------------------------------------------------- | ---------------------------------------- | -------------- | ----------------------------------------------------------------------------------------- |
| Australia            | 10 Working days, shared with caring                           | Builds up, no cap                        | None           | 10 Working days, all carried over                                                         |
| Bahamas              | 1 week                                                        | Year                                     | 6 months       | 5 Working days                                                                            |
| Bahrain              | 55 days                                                       | Year of service; 240 build up            | 3 months       | 55 Working days, up to 205 carried over                                                   |
| Bangladesh           | 14 days                                                       | Calendar year                            | None           | 14 Working days                                                                           |
| Brunei               | 14 Working days, 60 with hospital                             | Year                                     | 6 months       | 60 Working days                                                                           |
| Canada               | 10 Working days                                               | Calendar or vacation year                | None           | 10 Working days                                                                           |
| Eswatini             | 14 days on full pay and 14 on half                            | Year of employment                       | 3 months       | 28 Working days                                                                           |
| Ethiopia             | 6 months                                                      | 12 months from the first day of sickness | None           | 184 calendar days, counting every day                                                     |
| Gibraltar            | 6 weeks                                                       | Any 12 months                            | None           | 30 Working days in any 12 months                                                          |
| Haiti                | 15 days                                                       | Year                                     | None           | 15 Working days                                                                           |
| Hong Kong            | 2 days a month, then 4                                        | Builds up to 120                         | None           | 24 to 48 Working days, up to 120 carried over                                             |
| Hungary              | 15 Working days                                               | Calendar year                            | None           | 15 Working days                                                                           |
| Iraq                 | 30 calendar days                                              | Year of service; 180 build up            | None           | 30 calendar days, counting every day except Holidays, up to 150 carried over              |
| Ireland              | 5 Working days                                                | Calendar year                            | 13 weeks       | 5 Working days                                                                            |
| Israel               | 1.5 calendar days a month                                     | Builds up to 90                          | None           | 18 calendar days, counting every day except Holidays and Saturdays, up to 90 carried over |
| Jamaica              | 2 normal working weeks; 1 day per 22 worked in the first year | Year of employment                       | 4 months       | 10 Working days                                                                           |
| Jordan               | 14 days, 28 with hospital                                     | Year                                     | None           | 28 Working days                                                                           |
| Kenya                | 45 days                                                       | 12 months of service                     | 2 months       | 45 Working days                                                                           |
| Kuwait               | 75 days                                                       | Year                                     | None           | 75 Working days                                                                           |
| Laos                 | 30 days                                                       | Year                                     | None           | 30 Working days                                                                           |
| Lebanon              | 1 to 5 months by service                                      | Year                                     | 3 months       | 31 to 153 calendar days, counting every day                                               |
| Macau                | 30 Working days in a row or 45 separate                       | Calendar year                            | None           | 45 Working days                                                                           |
| Malawi               | 12 weeks                                                      | Year                                     | 12 months      | 60 Working days                                                                           |
| Malaysia             | 14 to 22 days by service, and 60 for hospital                 | Calendar year                            | None           | 74 to 82 Working days                                                                     |
| Maldives             | 30 days                                                       | Year of employment                       | None           | 30 Working days                                                                           |
| Malta                | 80 hours                                                      | Calendar year                            | None           | 80h                                                                                       |
| Myanmar              | 30 days                                                       | Year                                     | 6 months       | 30 Working days                                                                           |
| Namibia              | 30 Working days                                               | 36 months of service                     | None           | 30 Working days                                                                           |
| Nepal                | 12 days                                                       | Year; 45 build up                        | None           | 12 Working days, up to 45 carried over                                                    |
| New Zealand          | 10 Working days, shared with caring                           | 12 months from month 6; 20 build up      | 6 months       | 10 Working days, up to 10 carried over for 12 months                                      |
| Oman                 | 182 days                                                      | Year                                     | None           | 182 Working days                                                                          |
| Pakistan             | 16 days (factories), 8 (shops)                                | Year; shops build up to 16               | None           | 8 Working days, up to 8 carried over                                                      |
| Palestine            | 28 days                                                       | Year                                     | None           | 28 Working days                                                                           |
| Panama               | 12 hours for every 26 days worked, 144 a year                 | Year; 2 years’ kept for the third        | None           | 18 Working days, all carried over for 24 months                                           |
| Puerto Rico          | A Working day a month                                         | Calendar year; 15 build up               | None           | 12 Working days, up to 11 carried over for 11 months, up to 15 carried over               |
| Qatar                | 12 weeks                                                      | Year of service                          | 3 months       | 84 calendar days, counting every day                                                      |
| Saudi Arabia         | 120 days                                                      | 12 months from the first sick day        | None           | 120 Working days in 12 months from the first day taken                                    |
| Singapore            | 14 Working days, 60 with hospital                             | Year                                     | 3 months       | 60 Working days                                                                           |
| South Africa         | 6 weeks' Working days (30)                                    | 36 months of service                     | None           | 30 Working days                                                                           |
| South Sudan          | 12 days                                                       | Year of service                          | None           | 12 Working days                                                                           |
| Sri Lanka            | 7 days, shared with casual leave                              | Year of employment                       | None           | 7 Working days                                                                            |
| Syria                | 180 days                                                      | Contract year                            | None           | 180 Working days                                                                          |
| Taiwan               | 30 days, hospital apart                                       | Year                                     | None           | 30 Working days                                                                           |
| Tanzania             | 126 calendar days                                             | 36 months of service                     | 6 months       | 126 calendar days, counting every day                                                     |
| Timor-Leste          | 12 days                                                       | Year                                     | None           | 12 Working days                                                                           |
| United Arab Emirates | 90 days                                                       | Year of service                          | None           | 90 Working days                                                                           |
| United States        | 12 weeks, shared with family leave                            | 12 months                                | None           | 60 Working days in any 12 months                                                          |
| Vietnam              | 30 to 60 Working days by years insured                        | Calendar year                            | None           | 30 to 60 Working days                                                                     |
| Zimbabwe             | 90 days, and 90 more on a doctor's opinion                    | Year of service                          | None           | 180 Working days                                                                          |

<!-- /templates -->

What Time can't hold, beyond those rules:

- **South Africa**: 30 days over 36 months. The template gives 30 every year, which never gives less.
- **Taiwan**: hospital stays have a limit of a year within two years. Add an Adjustment for the days in hospital.
- **Hong Kong**: only absences of 4 days or more in a row use paid sickness days. Add an Adjustment for shorter ones.
- **Vietnam**: the amount grows by years insured, with any employer. Set the Service date back, or give a Yearly addition.
- **United States**: one amount shared by several Types, and no Waiting period on a Rolling period. The template has none, which gives more.
- **Australia, New Zealand and Sri Lanka**: one amount shared with caring or casual leave, so one Type for both.

Five earlier suggestions to count are dropped. **Thailand's** leave has no limit, and only pay stops at 30 days. **Peru's** 20 days is the employer's share of pay. **Yemen's** 8 months name no year, and unpaid leave follows until recovery. **Afghanistan's** 20 days and **Bhutan's** 5 rest on sources that aren't the law or an official page of theirs.

Two carry-over caps suggested before gave less than the law: Bahrain's is 205 days, not 185, and Israel's 90, not 72.

## Not offered

<!-- templates: not-offered -->

- **Kosovo**: The platform's list of Countries leaves it out, so no Worker or Policy can be there. A template was written and passed its tests (`countries/xk.ts` in commit 57e285e1), ready if the list ever has it.
- **North Korea**: No statute was found, and there is no ordinary private sector. The figures in the JSON are a guess.
- **Vatican City**: The Holy See is in effect the only employer, and there is no private-sector law.

<!-- /templates -->

## Where one national Policy isn't enough

A Country template holds only the national law. These need Region Policies most, in this order:

1. **USA**: federal law gives almost nothing. Paid sick leave, family leave and bereavement leave are set by states and some cities.
2. **Canada**: the federal code covers only federally regulated employers, such as banks, airlines and telecoms. Most Workers are under provincial law.
3. **India**: state Shops and Establishments Acts govern most offices and shops. Each has a Region template, or a line saying why it has none.
4. **China**: provinces set maternity, paternity and marriage leave well above the national figures. Each has a Region template.
5. **Pakistan**: all labour law is provincial. The Country template gives what every Region's law does, and Punjab, Sindh, Balochistan and Islamabad have Region templates that add to it.
6. **Smaller differences**: Bosnia and Herzegovina's entities, Chile's far south, Russia's north, Australian states' long service leave, Kurdistan in Iraq, and Northern Ireland. The UAE's DIFC and ADGM have laws of their own but aren't ISO Regions, so a Region Policy can't be for them.

The regional figures found are in the JSON (`regionalVariation`). They are summaries, some from memory, and need research of their own.

## Before any template is used

- **Sickness has had its second pass** ([above](#sickness-what-is-counted)). Several statutes were read in translations or unofficial copies, and whether Punjab's Labour Code of 2026 is in force couldn't be confirmed.
- **Saudi Arabia** gives "21 days" without saying which kind. The template takes Working days, the generous reading. Reported ministry guidance says calendar days, so it needs local counsel.
- **The Dominican Republic**: whether Saturdays count, and whether the step after five years is 18 days off or 14 paid as 18. The template takes the generous reading of both.
- **Uruguay**: a father of twins, or of a premature baby, has 33 days: the law starts social security's 30 after the employer's 3. Social security's page can be read as 30 in all.
- **Mostly secondary sources**: Bhutan's amounts all rest on one guide, and Afghanistan's law couldn't be read. Azerbaijan's, Indonesia's and Thailand's newest acts, India's codes and Greece's Labour Code were read only in others' summaries.
- **Not found to be in force**: Portugal's 2027 parental law, San Marino's 2026 paternity bill, Jordan's 2025 bill, Punjab's Labour Code, and the Cabinet's order for Taiwan's longer leave from 2027. Each template takes the generous reading.
- **A text that couldn't be opened**: Paraguay's Ley 7534/2025, which changed maternity leave.

- **No text of the law**: the Isle of Man’s. The government’s sites refused automated requests, so its amounts rest on consultation papers, and bereavement on press reports.
- **No number of days in the law**: Sierra Leone’s Act gives Annual leave without saying how many, so its template records it without counting. An Administrator sets the days from the trade’s agreement or the contracts.
- **Agreements that may bind everyone**: Senegal’s days for family events rest on an agreement made binding in 1983, and its successor’s order wasn’t found. No such order was found for Benin’s or Togo’s, and Tunisia’s wasn’t confirmed, so those three leave these Types out and say how to add them.
- **Ethiopia’s maternity leave** is “consecutive” days in one paragraph and “working days” in the next. The template takes the first, the paragraph that grants it.
- **Zambia**: regulations of 2020 seem to take Annual leave from every “employee”. They weren’t opened, and the template keeps the Act’s 24 days.
- **New laws to watch for**: Eswatini’s Employment Bill, Uganda’s amending Act, signed in April 2026 with no start date confirmed, and Morocco’s planned reform.

These templates cite only secondary sources:

<!-- templates: secondary-only -->

Afghanistan, Cyprus, Greece.

<!-- /templates -->

Changes already enacted, which will need new versions of a template:

| When                  | Country     | Change                                                                                             |
| --------------------- | ----------- | -------------------------------------------------------------------------------------------------- |
| Each January to 2030  | Andorra     | Paternity leave rises in steps from 10 weeks to 20                                                 |
| January 2028 and 2029 | Brazil      | Paternity leave rises to 15 days, then 20 if a fiscal target is met                                |
| 6 August 2028         | New Zealand | The Employment Leave Act 2026 replaces the Holidays Act: leave in hours, earned from the first day |

## How it was done

Agents researched the Countries by region, to one brief, on 28 December 2026, and 41 more in the same way on 30 December. Those 41 have been read once, and each one’s template was written by the agent that read its law. Another agent then tried to disprove a figure or two in twelve of them, those most likely to be wrong. None was, though which days Ethiopia’s maternity leave counts stays unsettled. Six claims that decide a feature or a figure were then checked again by another agent, trying to disprove them: Saturdays in Finland and Uruguay, joiners in Norway and Sweden, Brazil's changes, and Saudi Arabia's unit. All held but Saudi Arabia's, which stays unsettled; Brazil's five-day week is in force, but capped at 42 hours until late 2027, not yet 40. The 36 sickness limits found, Kosovo's among them, have since been checked too. Everything else has been read once.

The templates were then written from the JSON on the same day, a batch for each part of the world, each figure left unverified checked again or said to be unchecked. Where a template was found right and the JSON wrong, the JSON was corrected.

In the JSON, `grade` and `suggestedPolicy` are as each agent gave them, before any decision. `decided` is what the templates were written from: its `annualPolicy`, where there is one, and its `sicknessPolicy` replace those parts of `suggestedPolicy`, and its `grade` is from before calendar days were built (`fitsOnceBuilt`). `decided.notOffered` is why a Country has no template, and `sicknessLimit.inBrief` is the law in the sickness table above.

## Every Country

"Best source" is the strongest kind cited, not a promise that it was read in full or covers every figure. An amount is the template's, which gives more than the law in some workarounds, such as Hungary's.

<!-- templates: every-country -->

### North and South America, and Oceania

| Country       | Annual leave the template gives                                        | Grade      | Best source |
| ------------- | ---------------------------------------------------------------------- | ---------- | ----------- |
| Argentina     | 14 to 35 calendar days, counting every day                             | Fits       | Statute     |
| Australia     | 20 Working days                                                        | Fits       | Statute     |
| Bolivia       | 15 to 30 Working days                                                  | Fits       | Statute     |
| Brazil        | 30 calendar days, counting every day                                   | Fits       | Statute     |
| Canada        | 10 to 20 Working days                                                  | Fits       | Official    |
| Chile         | 15 to 28 Working days                                                  | Fits       | Statute     |
| Colombia      | 15 Working days                                                        | Fits       | Statute     |
| Ecuador       | 15 to 30 calendar days, counting every day                             | Fits       | Statute     |
| Guyana        | 12 calendar days, counting every day except Holidays and Sundays       | Fits       | Statute     |
| New Zealand   | 20 Working days                                                        | Fits       | Official    |
| Paraguay      | 12 to 30 calendar days, counting every day except Holidays and Sundays | Fits       | Statute     |
| Peru          | 30 calendar days, counting every day                                   | Fits       | Statute     |
| Suriname      | 12 to 18 calendar days, counting every day except Holidays and Sundays | Workaround | Statute     |
| United States | None                                                                   | Workaround | Statute     |
| Uruguay       | 20 to 32 calendar days, counting every day except Holidays and Sundays | Workaround | Statute     |
| Venezuela     | 15 to 30 Working days                                                  | Fits       | Statute     |

### Central America and the Caribbean

| Country            | Annual leave the template gives                                  | Grade | Best source |
| ------------------ | ---------------------------------------------------------------- | ----- | ----------- |
| Bahamas            | 10 to 15 Working days                                            | Fits  | Statute     |
| Barbados           | 15 to 20 Working days                                            | Fits  | Statute     |
| Costa Rica         | 13 calendar days, counting every day except Holidays and Sundays | Fits  | Statute     |
| Dominican Republic | 14 to 18 Working days                                            | Fits  | Statute     |
| El Salvador        | 15 calendar days, counting every day                             | Fits  | Statute     |
| Guatemala          | 15 Working days                                                  | Fits  | Statute     |
| Haiti              | 15 calendar days, counting every day except Holidays             | Fits  | Statute     |
| Honduras           | 10 to 20 Working days                                            | Fits  | Statute     |
| Jamaica            | 10 to 15 Working days                                            | Fits  | Statute     |
| Nicaragua          | 30 calendar days, counting every day except Holidays             | Fits  | Statute     |
| Panama             | 33 calendar days, counting every day except Holidays             | Fits  | Statute     |
| Puerto Rico        | 6 to 15 Working days                                             | Fits  | Statute     |
| Trinidad & Tobago  | None                                                             | Fits  | Statute     |

### Africa

| Country          | Annual leave the template gives                                        | Grade      | Best source |
| ---------------- | ---------------------------------------------------------------------- | ---------- | ----------- |
| Algeria          | 30 calendar days, counting every day                                   | Fits       | Statute     |
| Benin            | 24 to 30 calendar days, counting every day except Holidays and Sundays | Fits       | Statute     |
| Cameroon         | 18 to 38 calendar days, counting every day except Holidays and Sundays | Fits       | Statute     |
| Congo - Kinshasa | 12 to 22 calendar days, counting every day except Holidays and Sundays | Fits       | Statute     |
| Côte d’Ivoire    | 27 to 35 calendar days, counting every day except Holidays and Sundays | Fits       | Statute     |
| Egypt            | 15 to 30 Working days                                                  | Fits       | Statute     |
| Eswatini         | 14 calendar days, counting every day except Holidays                   | Fits       | Statute     |
| Ethiopia         | 16 to 41 Working days                                                  | Fits       | Statute     |
| Gabon            | 24 to 54 calendar days, counting every day except Holidays and Sundays | Fits       | Statute     |
| Ghana            | 15 Working days                                                        | Fits       | Statute     |
| Kenya            | 21 Working days                                                        | Fits       | Statute     |
| Malawi           | 15 Working days                                                        | Fits       | Statute     |
| Morocco          | 18 to 30 Working days                                                  | Fits       | Statute     |
| Mozambique       | 12 to 30 calendar days, counting every day except Holidays             | Fits       | Statute     |
| Namibia          | 20 Working days                                                        | Workaround | Statute     |
| Nigeria          | 6 Working days                                                         | Fits       | Statute     |
| Rwanda           | 18 to 21 Working days                                                  | Fits       | Statute     |
| Senegal          | 24 to 31 calendar days, counting every day except Holidays and Sundays | Fits       | Statute     |
| Sierra Leone     | Not counted                                                            | Workaround | Statute     |
| South Africa     | 15 Working days                                                        | Workaround | Statute     |
| South Sudan      | 21 to 30 Working days                                                  | Fits       | Statute     |
| Sudan            | 20 to 30 calendar days, counting every day                             | Fits       | Statute     |
| Tanzania         | 28 calendar days, counting every day                                   | Workaround | Statute     |
| Togo             | 30 calendar days, counting every day                                   | Fits       | Statute     |
| Tunisia          | 12 to 18 calendar days, counting every day except Holidays and Sundays | Fits       | Statute     |
| Uganda           | 21 Working days                                                        | Fits       | Statute     |
| Zambia           | 24 Working days                                                        | Fits       | Statute     |
| Zimbabwe         | 0 to 31 calendar days, counting every day                              | Fits       | Statute     |

### Western Europe

| Country        | Annual leave the template gives                                        | Grade      | Best source |
| -------------- | ---------------------------------------------------------------------- | ---------- | ----------- |
| Andorra        | 30 calendar days, counting every day                                   | Fits       | Statute     |
| Austria        | 25 to 30 Working days                                                  | Fits       | Statute     |
| Belgium        | 20 Working days                                                        | Workaround | Statute     |
| Denmark        | 25 Working days                                                        | Fits       | Statute     |
| Finland        | 30 calendar days, counting every day except Holidays and Sundays       | Workaround | Statute     |
| France         | 30 calendar days, counting every day except Holidays and Sundays       | Fits       | Statute     |
| Germany        | 20 Working days                                                        | Fits       | Statute     |
| Gibraltar      | 15 to 25 Working days                                                  | Fits       | Statute     |
| Iceland        | 24 Working days                                                        | Workaround | Statute     |
| Ireland        | 20 Working days                                                        | Workaround | Statute     |
| Isle of Man    | 20 Working days                                                        | Fits       | Official    |
| Italy          | 20 Working days                                                        | Fits       | Statute     |
| Liechtenstein  | 20 Working days                                                        | Fits       | Statute     |
| Luxembourg     | 26 Working days                                                        | Fits       | Official    |
| Malta          | 216h                                                                   | Workaround | Statute     |
| Monaco         | 30 to 36 calendar days, counting every day except Holidays and Sundays | Workaround | Official    |
| Netherlands    | 20 Working days                                                        | Fits       | Statute     |
| Norway         | 25 calendar days, counting every day except Holidays and Sundays       | Fits       | Statute     |
| Portugal       | 22 Working days                                                        | Workaround | Statute     |
| San Marino     | 26 Working days                                                        | Workaround | Statute     |
| Spain          | 30 calendar days, counting every day                                   | Fits       | Statute     |
| Sweden         | 25 Working days                                                        | Fits       | Statute     |
| Switzerland    | 20 Working days                                                        | Fits       | Statute     |
| United Kingdom | 20 Working days                                                        | Fits       | Statute     |

### Central and Eastern Europe

| Country                | Annual leave the template gives                                        | Grade      | Best source |
| ---------------------- | ---------------------------------------------------------------------- | ---------- | ----------- |
| Albania                | 22 Working days                                                        | Fits       | Statute     |
| Belarus                | 24 calendar days, counting every day except Holidays                   | Fits       | Statute     |
| Bosnia and Herzegovina | 20 Working days                                                        | Fits       | Statute     |
| Bulgaria               | 20 Working days                                                        | Fits       | Statute     |
| Croatia                | 20 Working days                                                        | Fits       | Statute     |
| Cyprus                 | 20 Working days                                                        | Fits       | Secondary   |
| Czechia                | 20 Working days                                                        | Fits       | Statute     |
| Estonia                | 28 calendar days, counting every day except Holidays                   | Fits       | Statute     |
| Greece                 | 20 to 26 Working days                                                  | Workaround | Secondary   |
| Hungary                | 30 Working days                                                        | Workaround | Statute     |
| Latvia                 | 28 calendar days, counting every day except Holidays                   | Fits       | Statute     |
| Lithuania              | 20 to 29 Working days                                                  | Fits       | Statute     |
| Moldova                | 28 calendar days, counting every day except Holidays                   | Fits       | Official    |
| Montenegro             | 20 Working days                                                        | Fits       | Statute     |
| North Macedonia        | 20 Working days                                                        | Fits       | Statute     |
| Poland                 | 20 to 26 Working days                                                  | Fits       | Statute     |
| Romania                | 20 Working days                                                        | Fits       | Statute     |
| Russia                 | 28 calendar days, counting every day except Holidays                   | Fits       | Statute     |
| Serbia                 | 20 Working days                                                        | Fits       | Statute     |
| Slovakia               | 25 Working days                                                        | Workaround | Statute     |
| Slovenia               | 20 Working days                                                        | Fits       | Statute     |
| Turkey                 | 14 to 26 calendar days, counting every day except Holidays and Sundays | Fits       | Statute     |
| Ukraine                | 24 calendar days, counting every day except Holidays                   | Fits       | Statute     |

### The Middle East, the Caucasus and Central Asia

| Country              | Annual leave the template gives                            | Grade      | Best source |
| -------------------- | ---------------------------------------------------------- | ---------- | ----------- |
| Afghanistan          | 20 Working days                                            | Workaround | Secondary   |
| Armenia              | 20 Working days                                            | Fits       | Statute     |
| Azerbaijan           | 30 to 36 calendar days, counting every day except Holidays | Workaround | Statute     |
| Bahrain              | 30 calendar days, counting every day except Holidays       | Fits       | Statute     |
| Georgia              | 24 Working days                                            | Fits       | Statute     |
| Iran                 | 26 Working days                                            | Fits       | Statute     |
| Iraq                 | 21 to 49 calendar days, counting every day except Holidays | Fits       | Statute     |
| Israel               | 16 to 28 calendar days, counting every day except Holidays | Fits       | Statute     |
| Jordan               | 14 to 21 Working days                                      | Fits       | Statute     |
| Kazakhstan           | 24 calendar days, counting every day except Holidays       | Fits       | Statute     |
| Kuwait               | 30 Working days                                            | Fits       | Statute     |
| Kyrgyzstan           | 28 calendar days, counting every day except Holidays       | Fits       | Statute     |
| Lebanon              | 15 Working days                                            | Fits       | Statute     |
| Oman                 | 30 calendar days, counting every day except Holidays       | Fits       | Statute     |
| Palestine            | 14 to 21 calendar days, counting every day except Holidays | Fits       | Statute     |
| Qatar                | 21 to 28 calendar days, counting every day except Holidays | Fits       | Statute     |
| Saudi Arabia         | 21 to 30 Working days                                      | Fits       | Statute     |
| Syria                | 14 to 30 Working days                                      | Fits       | Statute     |
| Tajikistan           | 24 calendar days, counting every day except Holidays       | Fits       | Statute     |
| Turkmenistan         | 30 calendar days, counting every day except Holidays       | Fits       | Statute     |
| United Arab Emirates | 30 calendar days, counting every day                       | Fits       | Official    |
| Uzbekistan           | 21 to 29 calendar days, counting every day except Holidays | Fits       | Statute     |
| Yemen                | 30 calendar days, counting every day except Holidays       | Fits       | Statute     |

### South, East and Southeast Asia

| Country     | Annual leave the template gives                      | Grade      | Best source |
| ----------- | ---------------------------------------------------- | ---------- | ----------- |
| Bangladesh  | 18 calendar days, counting every day                 | Workaround | Statute     |
| Bhutan      | 18 Working days                                      | Fits       | Statute     |
| Brunei      | 7 to 14 Working days                                 | Fits       | Statute     |
| Cambodia    | 18 to 34 Working days                                | Fits       | Statute     |
| China       | 5 to 15 Working days                                 | Fits       | Statute     |
| Hong Kong   | 7 to 14 Working days                                 | Workaround | Official    |
| India       | 15 Working days                                      | Workaround | Statute     |
| Indonesia   | 12 Working days                                      | Workaround | Statute     |
| Japan       | 10 to 20 Working days                                | Fits       | Statute     |
| Laos        | 15 Working days                                      | Fits       | Statute     |
| Macau       | 6 to 12 Working days                                 | Fits       | Statute     |
| Malaysia    | 8 to 16 Working days                                 | Fits       | Statute     |
| Maldives    | 30 calendar days, counting every day except Holidays | Fits       | Statute     |
| Mongolia    | 15 to 29 Working days                                | Fits       | Statute     |
| Myanmar     | 10 calendar days, counting every day                 | Fits       | Statute     |
| Nepal       | 18.5 Working days                                    | Workaround | Statute     |
| Pakistan    | 14 calendar days, counting every day except Holidays | Workaround | Statute     |
| Philippines | 5 Working days                                       | Fits       | Statute     |
| Singapore   | 7 to 14 Working days                                 | Fits       | Statute     |
| South Korea | 11 to 25 Working days                                | Fits       | Statute     |
| Sri Lanka   | 14 Working days                                      | Workaround | Statute     |
| Taiwan      | 3 to 30 Working days                                 | Fits       | Statute     |
| Thailand    | 6 Working days                                       | Fits       | Statute     |
| Timor-Leste | 12 Working days                                      | Fits       | Statute     |
| Vietnam     | 12 to 22 Working days                                | Fits       | Statute     |

<!-- /templates -->
