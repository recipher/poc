# Which Countries' statutory leave can Time's Policies hold?

**28 December 2026.** Of 114 Countries, Time's Policies hold **53 today** and **31 more once two things are built**. **28 need a workaround**, and 2 aren't worth offering. No Country with an ordinary private sector is out of reach.

This is product research, not legal advice. Nobody has reviewed it legally, and most entries haven't been read twice. The full findings, with every source and everything left unverified, are in [`country-leave.json`](country-leave.json), one entry per Country. It replaces the gap list in [`time-policy-coverage.md`](time-policy-coverage.md), which was written before Accrual, Steps, Leave years per Worker, Occasions and Rolling periods shipped.

## What was asked

- **Countries**: South America, Europe and Asia, with the USA, Canada, the Dominican Republic, Australia, New Zealand and South Africa.
- **Types**: annual leave, sickness, maternity, paternity, bereavement and marriage. Other statutory leave is noted in the JSON (`otherLeave`).
- **The bar**: the national statutory minimum for a full-time, private-sector adult with a permanent contract. Pay and collective agreements are left out. An approximation never gives less than the law, as long as an Administrator makes the changes for each Worker that a workaround asks for.
- **The date**: the law as it stands on 1 January 2027.

The grades are for the whole Country, judged on its core rules. Rules for smaller groups, such as disabled Workers, minors or a complicated birth, are in the JSON as `edge` gaps, and need an Adjustment everywhere.

## What to build

31 Countries wait on the first two of these, and several of the workarounds get closer to the law with them.

1. **Calendar days for every way of counting**, with a choice of which days count: every day; every day except Holidays; or every day except Holidays and the weekly rest day. Today calendar days work only per Occasion, and count every day. Converting to Working days isn't a safe stand-in: 28 calendar days go further than 20 Working days for someone who books only Mondays to Fridays. Nor is converting a six-day week to five: Finland's Labour Council found it unlawful wherever it shortens anyone's leave (TN 1497-24), and Uruguay's Decreto 497/978 says Saturdays must be counted.
2. **The whole first year for joiners**, as a choice on a Type counted per Leave year. Norway and Sweden give joiners all 25 days.
3. **An Allowance that scales above 100%** for Workers with more days than the Full-time week. It changes no Country's grade, as the bar is a full-time Worker, but without it six-day Workers get too little wherever the template is for five days, such as Germany (24 against 20) and South Africa (18 against 15).

| Country              | What it needs                                                             |
| -------------------- | ------------------------------------------------------------------------- |
| Andorra              | Calendar days, every day                                                  |
| Argentina            | Calendar days, every day                                                  |
| Bahrain              | Calendar days, except Holidays                                            |
| Belarus              | Calendar days, except Holidays                                            |
| Brazil               | Calendar days, every day                                                  |
| Ecuador              | Calendar days, every day                                                  |
| Estonia              | Calendar days, except Holidays                                            |
| Guyana               | Calendar days, except the rest day and Holidays                           |
| Iraq                 | Calendar days, except Holidays                                            |
| Israel               | Calendar days, except Holidays                                            |
| Kazakhstan           | Calendar days, except Holidays                                            |
| Kyrgyzstan           | Calendar days, except Holidays                                            |
| Maldives             | Calendar days, except Holidays                                            |
| Moldova              | Calendar days, except Holidays                                            |
| Myanmar              | Calendar days, every day                                                  |
| Norway               | Calendar days, except the rest day and Holidays, and the whole first year |
| Oman                 | Calendar days, except Holidays                                            |
| Pakistan             | Calendar days, except Holidays                                            |
| Palestine            | Calendar days, except Holidays                                            |
| Paraguay             | Calendar days, except the rest day and Holidays                           |
| Peru                 | Calendar days, every day                                                  |
| Qatar                | Calendar days, except Holidays                                            |
| Russia               | Calendar days, except Holidays                                            |
| Spain                | Calendar days, every day                                                  |
| Sweden               | The whole first year                                                      |
| Tajikistan           | Calendar days, except Holidays                                            |
| Turkmenistan         | Calendar days, except Holidays                                            |
| Ukraine              | Calendar days, except Holidays (more generous than martial law's count)   |
| United Arab Emirates | Calendar days, every day                                                  |
| Uzbekistan           | Calendar days, except Holidays                                            |
| Yemen                | Calendar days, except Holidays                                            |

## Countries that need a workaround

Four causes account for most of these: leave earned in one year and taken in the next; more leave for age, children or earlier employers; leave earned by days worked; and one amount shared by several Types. Each would need personal data, hours worked or shared Balances, for a few Countries each, so none is worth building for now.

| Country       | What Time can't hold                                                                                                        | What the template does                                                                                                                                |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Afghanistan   | One 10-day pot a year covers marriage, bereavement and birth                                                                | Each Type gets its own 10 days: more than the law                                                                                                     |
| Azerbaijan    | Managers and specialists get 30 calendar days, everyone else 21                                                             | 30 for everyone, with Steps to 32, 34 and 36. Also needs calendar days                                                                                |
| Bangladesh    | Earned at 1 day per 18 worked                                                                                               | A flat 18 calendar days, the most the rate gives. Also needs calendar days                                                                            |
| Belgium       | Earned in one calendar year, taken in the next                                                                              | Monthly Accrual, with carry-over of everything for 12 months                                                                                          |
| Finland       | Earned from 1 April to 31 March, taken from the next summer                                                                 | Monthly Accrual, with carry-over of everything for 13 months. 30 days with Saturdays counting, which needs the rest-day form                          |
| France        | Earned from 1 June to 31 May, taken in the next year                                                                        | Monthly Accrual, with carry-over of everything for 12 months. 30 days with Saturdays counting, which needs the rest-day form                          |
| Greece        | Longer leave counts service with any employer                                                                               | Set each Worker's Service date back for earlier employers                                                                                             |
| Hong Kong     | Earned in one year, taken in the next; sick days build up to 120                                                            | Steps moved 12 months later, after a 12-month Waiting period. Sick leave carries over up to 120 days, which can exceed the law's ceiling              |
| Hungary       | Up to 10 more days by age, and up to 7 by children                                                                          | A yearly Adjustment for each Worker, or 30 for everyone and an Adjustment for children alone                                                          |
| Iceland       | Earned from 1 May to 30 April, taken in the next year                                                                       | Monthly Accrual, with carry-over of everything for 12 months                                                                                          |
| India         | Earned at 1 day per 20 worked; most Workers are under state laws                                                            | A flat 15, the most the rate gives. State figures wait for Region Policies                                                                            |
| Indonesia     | 30 calendar days after every five years, in place of that year's leave                                                      | A Type of its own per Occasion, and an Adjustment to that year's annual leave                                                                         |
| Ireland       | Sick leave runs by calendar year, annual leave from 1 April                                                                 | Both run by calendar year; ask counsel whether annual leave still meets the April year                                                                |
| Kosovo        | Longer leave counts work for any employer                                                                                   | Set each Worker's Service date back for earlier work                                                                                                  |
| Latvia        | 1 to 3 more days by number of children                                                                                      | A yearly Adjustment for each parent. Also needs calendar days                                                                                         |
| Malta         | An extra day for each public holiday that falls on a weekend                                                                | Edit the Allowance each December                                                                                                                      |
| Monaco        | Earned from 1 May to 30 April, taken in the next year; more by children                                                     | Monthly Accrual, with carry-over of everything for 12 months. 30 days with Saturdays counting, which needs the rest-day form                          |
| Nepal         | Earned at 1 day per 20 worked                                                                                               | A flat 18.5, the most the rate gives                                                                                                                  |
| Poland        | The 10 years for longer leave count every employer, and education                                                           | Set each Worker's Service date back, or give 26 to everyone                                                                                           |
| Portugal      | Joiners get 2 days a month, not a share of 22                                                                               | A small Adjustment for each joiner                                                                                                                    |
| San Marino    | The only act found sets leave by grade                                                                                      | 26 days, from one sector's collective agreement. Confirm with local counsel                                                                           |
| Slovakia      | A fifth week from the year a Worker turns 33, or while caring for a child                                                   | 25 days for everyone                                                                                                                                  |
| Slovenia      | 1 more day for each child under 15                                                                                          | A yearly Adjustment for each parent                                                                                                                   |
| South Africa  | Sick leave of 30 days runs over 36 months; bereavement shares a yearly pool with a sick child; parents share parental leave | 30 sick days each year with no carry-over; one yearly Type of 3 days for both reasons; 19 weeks for each parent, less the other's share by Adjustment |
| Sri Lanka     | The second year's leave depends on the joining quarter                                                                      | 14 days upfront, with a part-year share in the first: earlier than the law gives it                                                                   |
| Suriname      | Earned in one calendar year, taken in the next                                                                              | Monthly Accrual, with carry-over for 12 months. Saturdays count, which needs the rest-day form                                                        |
| United States | Only the FMLA: 12 unpaid weeks shared by sickness, birth and family care                                                    | Each Type gets 12 weeks, with a negative Adjustment as another is used. State laws wait for Region Policies                                           |
| Uruguay       | Earned in one calendar year, taken in the next                                                                              | Monthly Accrual, with carry-over for 12 months. Saturdays count, which needs the rest-day form                                                        |

## Sickness: what is counted

**36 Countries have a limit a template may count**, each read in a statute or on an official page on 28 December 2026. **The other 78 record sickness without counting it**, each with its reason in the JSON; where no statute was read for one, the reason says so or rests on the first pass. In the JSON, `sicknessLimit` holds each finding with its sources and the date, and `decided.sicknessPolicy` says what the template sets; both win over `suggestedPolicy`.

A limit is counted only where the law gives a number of days, weeks or months of leave over a year or another stated period. What an employer or insurer pays, how long a job is protected, and an amount for each illness aren't limits on the leave.

Four rules settle what the sources leave open, each giving a Worker no less than the law:

- **Days with no kind named** are counted as Working days, not pro-rated by Working pattern. 19 of the 36 don't say whether Holidays and rest days count. An employer who reads them as calendar days, as most would for Oman's 182 or Syria's 180, sets that instead.
- **Joiners get the whole first year**, unless the law gives them a share, as Hungary, Malta and Nepal do. A Waiting period is earned from the Start date, except New Zealand's.
- **More days for a hospital stay** (Brunei, Jordan, Malaysia and Singapore) are given to everyone, as Time can't tell the stays apart. An Administrator who wants the count exact sets the smaller amount and adds an Adjustment.
- **A law's year that isn't the Policy's Leave year** needs an Adjustment when the law's year turns: Bangladesh, Macau, Malaysia, Pakistan and Sri Lanka.

| Country              | By law                                        | Over                                | Waiting period | The template counts                                              |
| -------------------- | --------------------------------------------- | ----------------------------------- | -------------- | ---------------------------------------------------------------- |
| Australia            | 10 Working days, shared with caring           | Builds up, no cap                   | None           | 10 Working days, all carried over                                |
| Bahrain              | 55 days                                       | Year of service; 240 build up       | 3 months       | 55 Working days, 205 carried over                                |
| Bangladesh           | 14 days                                       | Calendar year                       | None           | 14 Working days                                                  |
| Brunei               | 14 Working days, 60 with hospital             | Year                                | 6 months       | 60 Working days                                                  |
| Canada               | 10 Working days                               | Calendar or vacation year           | 30 days        | 10 Working days                                                  |
| Hong Kong            | 2 days a month, then 4                        | Builds up to 120                    | None           | 24, then 48 Working days, 120 carried over                       |
| Hungary              | 15 Working days                               | Calendar year                       | None           | 15 Working days                                                  |
| Iraq                 | 30 calendar days                              | Year of service; 180 build up       | None           | 30 calendar days, except Holidays, 150 carried over              |
| Ireland              | 5 Working days                                | Calendar year                       | 13 weeks       | 5 Working days                                                   |
| Israel               | 1.5 calendar days a month                     | Builds up to 90                     | None           | 18 calendar days, except Holidays and Saturdays, 90 carried over |
| Jordan               | 14 days, 28 with hospital                     | Year                                | None           | 28 Working days                                                  |
| Kosovo               | 20 Working days                               | Year                                | None           | 20 Working days                                                  |
| Kuwait               | 75 days                                       | Year                                | None           | 75 Working days                                                  |
| Laos                 | 30 days                                       | Year                                | None           | 30 Working days                                                  |
| Lebanon              | 1 to 5 months by service                      | Year                                | 3 months       | 31 to 153 calendar days, every day                               |
| Macau                | 30 Working days in a row or 45 separate       | Calendar year                       | None           | 45 Working days                                                  |
| Malaysia             | 14 to 22 days by service, and 60 for hospital | Calendar year                       | None           | 74, 78, 82 Working days                                          |
| Maldives             | 30 days                                       | Year of employment                  | None           | 30 Working days                                                  |
| Malta                | 80 hours                                      | Calendar year                       | None           | 80 hours                                                         |
| Myanmar              | 30 days                                       | Year                                | 6 months       | 30 Working days                                                  |
| Nepal                | 12 days                                       | Year; 45 build up                   | None           | 12 Working days, 45 carried over                                 |
| New Zealand          | 10 Working days, shared with caring           | 12 months from month 6; 20 build up | 6 months       | 10 Working days, 10 carried over                                 |
| Oman                 | 182 days                                      | Year                                | None           | 182 Working days                                                 |
| Pakistan             | 16 days (factories), 8 (shops)                | Year; shops build up to 16          | None           | 16 Working days                                                  |
| Palestine            | 28 days                                       | Year                                | None           | 28 Working days                                                  |
| Qatar                | 12 weeks                                      | Year of service                     | 3 months       | 84 calendar days, every day                                      |
| Saudi Arabia         | 120 days                                      | 12 months from the first sick day   | None           | 120 Working days, Rolling period                                 |
| Singapore            | 14 Working days, 60 with hospital             | Year                                | 3 months       | 60 Working days                                                  |
| South Africa         | 6 weeks' Working days (30)                    | 36 months of service                | 6 months       | 30 Working days a year                                           |
| Sri Lanka            | 7 days, shared with casual leave              | Year of employment                  | None           | 7 Working days                                                   |
| Syria                | 180 days                                      | Contract year                       | None           | 180 Working days                                                 |
| Taiwan               | 30 days, hospital apart                       | Year                                | None           | 30 Working days                                                  |
| Timor-Leste          | 12 days                                       | Year                                | None           | 12 Working days                                                  |
| United Arab Emirates | 90 days                                       | Year of service                     | Probation      | 90 Working days                                                  |
| United States        | 12 weeks, shared with family leave            | 12 months                           | 12 months      | 60 Working days, Rolling period                                  |
| Vietnam              | 30 to 60 Working days by years insured        | Calendar year                       | None           | 30, 40, 60 Working days                                          |

What Time can't hold, beyond those rules:

- **South Africa**: 30 days over 36 months. The template gives 30 every year, which never gives less.
- **Taiwan**: hospital stays have a limit of a year within two years. Add an Adjustment for the days in hospital.
- **Hong Kong**: only absences of 4 days or more in a row use paid sickness days. Add an Adjustment for shorter ones.
- **Vietnam**: the amount grows by years insured, with any employer. Set the Service date back, or add an Adjustment.
- **United States**: one amount shared by several Types, and no Waiting period on a Rolling period. Leave it out, which gives more.
- **Australia, New Zealand and Sri Lanka**: one amount shared with caring or casual leave, so one Type for both.

Five earlier suggestions to count are dropped. **Thailand's** leave has no limit, and only pay stops at 30 days. **Peru's** 20 days is the employer's share of pay. **Yemen's** 8 months name no year, and unpaid leave follows until recovery. **Afghanistan's** 20 days and **Bhutan's** 5 rest on sources that aren't the law or an official page of theirs.

Two carry-over caps suggested before gave less than the law: Bahrain's is 205 days, not 185, and Israel's 90, not 72.

## Not offered

- **North Korea**: no statute was found, and there is no ordinary private sector. Its figures in the JSON are a guess.
- **Vatican City**: the Holy See is in effect the only employer, and there is no private-sector law.

## Where one national Policy isn't enough

These need Region Policies most, in this order:

1. **USA**: federal law gives almost nothing. Paid sick leave, family leave and bereavement leave are set by states and some cities.
2. **Canada**: the federal code covers only federally regulated employers, such as banks, airlines and telecoms. Most Workers are under provincial law.
3. **India**: state Shops and Establishments Acts govern most offices and shops.
4. **China**: provinces set maternity and marriage leave well above the national figures.
5. **Pakistan**: all labour law is provincial.
6. **Smaller differences**: Bosnia and Herzegovina's entities, Chile's far south, Russia's north, Australian states' long service leave, Kurdistan in Iraq, and Northern Ireland. The UAE's DIFC and ADGM have laws of their own but aren't ISO Regions, so a Region Policy can't be for them.

The regional figures found are in the JSON (`regionalVariation`). They are summaries, some from memory, and need research of their own.

## Before any template is used

- **Sickness has had its second pass** ([above](#sickness-what-is-counted)). Several statutes were read in translations or unofficial copies, and Pakistan's provinces, Punjab's new Labour Code among them, weren't checked.
- **Saudi Arabia** gives "21 days" without saying which kind. The template takes Working days, the generous reading. Reported ministry guidance says calendar days, so it needs local counsel.
- **The Dominican Republic**: whether Saturdays count, and whether the step after five years is 18 days off or 14 paid as 18. The template takes the generous reading of both.
- **Secondary sources only**: Afghanistan, Cyprus, Greece, Indonesia, Jordan, Kuwait, North Korea, Thailand. For Jordan, Kuwait and Thailand, the statute has since been read for sickness alone.
- **Other weak entries**: Afghanistan (nobody could read the law), Bhutan (one guide), San Marino (is the act still in force?), Pakistan (is Punjab's new code?), Guyana (maternity rests on one vendor), and Portugal's 2027 parental leave (promulgated, publication unconfirmed).

Changes already enacted, which will need new versions of a template:

| When                  | Country     | Change                                                                                             |
| --------------------- | ----------- | -------------------------------------------------------------------------------------------------- |
| Each January to 2030  | Andorra     | Paternity leave rises in steps from 10 weeks to 20                                                 |
| January 2028 and 2029 | Brazil      | Paternity leave rises to 15 days, then 20 if a fiscal target is met                                |
| 6 August 2028         | New Zealand | The Employment Leave Act 2026 replaces the Holidays Act: leave in hours, earned from the first day |

## How it was done

Agents researched the Countries by region, to one brief, on 28 December 2026. Six claims that decide a feature or a figure were then checked again by another agent, trying to disprove them: Saturdays in Finland and Uruguay, joiners in Norway and Sweden, Brazil's changes, and Saudi Arabia's unit. All held but Saudi Arabia's, which stays unsettled; Brazil's five-day week is in force, but capped at 42 hours until late 2027, not yet 40. The 36 sickness limits a template counts have since been checked too. Everything else has been read once.

In the JSON, `grade` and `suggestedPolicy` are as each agent gave them, before the decisions above. `decided` is what stands: its `grade` is the one used here, its `annualPolicy`, where there is one, replaces the annual leave in `suggestedPolicy`, and its `sicknessPolicy` replaces the sickness.

## Every Country

"Best source" is the strongest kind cited, not a promise that it was read in full or covers every figure.

### South America

| Country   | Annual leave by law                       | Grade           | Best source |
| --------- | ----------------------------------------- | --------------- | ----------- |
| Argentina | 14 to 35 calendar days, Holidays included | Fits once built | Statute     |
| Bolivia   | 15 to 30 Working days                     | Fits today      | Statute     |
| Brazil    | 30 calendar days, Holidays included       | Fits once built | Statute     |
| Chile     | 15 to 25 Working days                     | Fits today      | Statute     |
| Colombia  | 15 Working days                           | Fits today      | Statute     |
| Ecuador   | 15 to 30 calendar days, Holidays included | Fits once built | Statute     |
| Guyana    | 12 six-day-week days                      | Fits once built | Statute     |
| Paraguay  | 12 to 30 six-day-week days                | Fits once built | Statute     |
| Peru      | 30 calendar days, Holidays included       | Fits once built | Statute     |
| Suriname  | 12 to 18 six-day-week days                | Workaround      | Statute     |
| Uruguay   | 20 to 29 six-day-week days                | Workaround      | Statute     |
| Venezuela | 15 to 30 Working days                     | Fits today      | Statute     |

### North America and the Caribbean

| Country            | Annual leave by law        | Grade      | Best source |
| ------------------ | -------------------------- | ---------- | ----------- |
| Canada             | 2 to 4 weeks               | Fits today | Official    |
| Dominican Republic | 14 to 18 six-day-week days | Fits today | Statute     |
| United States      | None                       | Workaround | Statute     |

### Europe

| Country                | Annual leave by law                    | Grade           | Best source |
| ---------------------- | -------------------------------------- | --------------- | ----------- |
| Albania                | 22 Working days                        | Fits today      | Statute     |
| Andorra                | 30 calendar days, Holidays included    | Fits once built | Statute     |
| Austria                | 30 to 36 six-day-week days             | Fits today      | Statute     |
| Belarus                | 24 calendar days                       | Fits once built | Statute     |
| Belgium                | 20 Working days                        | Workaround      | Statute     |
| Bosnia and Herzegovina | 20 Working days                        | Fits today      | Statute     |
| Bulgaria               | 20 Working days                        | Fits today      | Statute     |
| Croatia                | 4 weeks                                | Fits today      | Statute     |
| Cyprus                 | 20 Working days                        | Fits today      | Secondary   |
| Czechia                | 4 weeks                                | Fits today      | Statute     |
| Denmark                | 25 Working days                        | Fits today      | Statute     |
| Estonia                | 28 calendar days                       | Fits once built | Statute     |
| Finland                | 24 to 30 six-day-week days             | Workaround      | Statute     |
| France                 | 30 six-day-week days                   | Workaround      | Statute     |
| Germany                | 24 six-day-week days                   | Fits today      | Statute     |
| Greece                 | 20 to 26 Working days                  | Workaround      | Secondary   |
| Hungary                | 20 Working days                        | Workaround      | Statute     |
| Iceland                | 24 Working days                        | Workaround      | Statute     |
| Ireland                | 4 weeks                                | Workaround      | Statute     |
| Italy                  | 4 weeks                                | Fits today      | Statute     |
| Kosovo                 | 20 to 28 Working days                  | Workaround      | Statute     |
| Latvia                 | 4 weeks                                | Workaround      | Statute     |
| Liechtenstein          | 4 weeks                                | Fits today      | Statute     |
| Lithuania              | 20 to 29 Working days                  | Fits today      | Statute     |
| Luxembourg             | 26 Working days                        | Fits today      | Official    |
| Malta                  | 192 hours                              | Workaround      | Statute     |
| Moldova                | 28 calendar days                       | Fits once built | Official    |
| Monaco                 | 30 to 36 six-day-week days             | Workaround      | Official    |
| Montenegro             | 20 Working days                        | Fits today      | Statute     |
| Netherlands            | 4 weeks                                | Fits today      | Statute     |
| North Macedonia        | 20 Working days                        | Fits today      | Statute     |
| Norway                 | 25 six-day-week days                   | Fits once built | Statute     |
| Poland                 | 20 to 26 Working days                  | Workaround      | Statute     |
| Portugal               | 22 Working days                        | Workaround      | Statute     |
| Romania                | 20 Working days                        | Fits today      | Statute     |
| Russia                 | 28 calendar days                       | Fits once built | Statute     |
| San Marino             | By grade; 26 Working days by agreement | Workaround      | Statute     |
| Serbia                 | 20 Working days                        | Fits today      | Statute     |
| Slovakia               | 4 weeks                                | Workaround      | Statute     |
| Slovenia               | 4 weeks                                | Workaround      | Statute     |
| Spain                  | 30 calendar days, Holidays included    | Fits once built | Statute     |
| Sweden                 | 25 Working days                        | Fits once built | Statute     |
| Switzerland            | 4 weeks                                | Fits today      | Statute     |
| Turkey                 | 14 to 26 six-day-week days             | Fits today      | Statute     |
| Ukraine                | 24 calendar days, Holidays included    | Fits once built | Statute     |
| United Kingdom         | 5.6 weeks                              | Fits today      | Statute     |
| Vatican City           | 158 hours                              | Not offered     | Statute     |

### Middle East, Caucasus and Central Asia

| Country              | Annual leave by law                 | Grade           | Best source |
| -------------------- | ----------------------------------- | --------------- | ----------- |
| Afghanistan          | 20 Working days                     | Workaround      | Secondary   |
| Armenia              | 20 Working days                     | Fits today      | Statute     |
| Azerbaijan           | 21 to 27 calendar days              | Workaround      | Statute     |
| Bahrain              | 30 calendar days                    | Fits once built | Statute     |
| Georgia              | 24 Working days                     | Fits today      | Statute     |
| Iran                 | 26 six-day-week days                | Fits today      | Statute     |
| Iraq                 | 21 to 31 calendar days              | Fits once built | Statute     |
| Israel               | 16 to 28 calendar days              | Fits once built | Statute     |
| Jordan               | 14 to 21 Working days               | Fits today      | Secondary   |
| Kazakhstan           | 24 calendar days                    | Fits once built | Statute     |
| Kuwait               | 30 Working days                     | Fits today      | Secondary   |
| Kyrgyzstan           | 28 calendar days                    | Fits once built | Statute     |
| Lebanon              | 15 Working days                     | Fits today      | Statute     |
| Oman                 | 30 calendar days                    | Fits once built | Statute     |
| Palestine            | 2 to 3 weeks                        | Fits once built | Statute     |
| Qatar                | 3 to 4 weeks                        | Fits once built | Statute     |
| Saudi Arabia         | 21 to 30 Working days               | Fits today      | Statute     |
| Syria                | 14 to 30 Working days               | Fits today      | Statute     |
| Tajikistan           | 24 calendar days                    | Fits once built | Statute     |
| Turkmenistan         | 30 calendar days                    | Fits once built | Statute     |
| United Arab Emirates | 30 calendar days, Holidays included | Fits once built | Official    |
| Uzbekistan           | 21 to 29 calendar days              | Fits once built | Statute     |
| Yemen                | 30 calendar days                    | Fits once built | Statute     |

### South, East and Southeast Asia

| Country     | Annual leave by law                 | Grade           | Best source |
| ----------- | ----------------------------------- | --------------- | ----------- |
| Bangladesh  | 18 calendar days, Holidays included | Workaround      | Statute     |
| Bhutan      | 18 Working days                     | Fits today      | Statute     |
| Brunei      | 7 to 14 Working days                | Fits today      | Statute     |
| Cambodia    | 18 to 28 Working days               | Fits today      | Statute     |
| China       | 5 to 15 Working days                | Fits today      | Statute     |
| Hong Kong   | 7 to 14 Working days                | Workaround      | Official    |
| India       | 15 Working days                     | Workaround      | Statute     |
| Indonesia   | 12 Working days                     | Workaround      | Secondary   |
| Japan       | 10 to 20 Working days               | Fits today      | Statute     |
| Laos        | 15 Working days                     | Fits today      | Statute     |
| Macau       | 6 to 12 Working days                | Fits today      | Statute     |
| Malaysia    | 8 to 16 Working days                | Fits today      | Statute     |
| Maldives    | 30 calendar days                    | Fits once built | Statute     |
| Mongolia    | 15 to 29 Working days               | Fits today      | Statute     |
| Myanmar     | 10 calendar days, Holidays included | Fits once built | Statute     |
| Nepal       | 18 Working days                     | Workaround      | Statute     |
| North Korea | 14 calendar days                    | Not offered     | Secondary   |
| Pakistan    | 14 calendar days                    | Fits once built | Statute     |
| Philippines | 5 Working days                      | Fits today      | Statute     |
| Singapore   | 7 to 14 Working days                | Fits today      | Official    |
| South Korea | 11 to 25 Working days               | Fits today      | Statute     |
| Sri Lanka   | 14 Working days                     | Workaround      | Statute     |
| Taiwan      | 3 to 30 Working days                | Fits today      | Statute     |
| Thailand    | 6 Working days                      | Fits today      | Secondary   |
| Timor-Leste | 12 Working days                     | Fits today      | Statute     |
| Vietnam     | 12 to 20 Working days               | Fits today      | Statute     |

### Oceania and Africa

| Country      | Annual leave by law | Grade      | Best source |
| ------------ | ------------------- | ---------- | ----------- |
| Australia    | 4 weeks             | Fits today | Statute     |
| New Zealand  | 4 weeks             | Fits today | Official    |
| South Africa | 21 calendar days    | Workaround | Statute     |
