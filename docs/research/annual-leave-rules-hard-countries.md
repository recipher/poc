# Statutory leave rules in ten "hard" countries, mapped to Time's Policy model

**Question.** For the Netherlands, France, Brazil, Japan, South Korea, Denmark, Finland, Belgium, Austria and Italy: what does the statute say about annual leave (amount, unit, earning, leave year, carry-over, blocks and timing) and the other leave rules that are hard to model? Which of them fit Time's Policy model today, and which need something new?

**Date.** 2026-12-16.

**Method.** I read each statute on its official portal or open-data feed, as consolidated on or close to this date, and say which version I read. Where the portal blocked automated access I used another official channel: the Dutch BWB XML repository, France's _Code du travail numérique_ (the Labour Ministry's mirror of Legifrance), and the Austrian RIS open-data API. Claims taken from a secondary source are marked **(secondary, lower confidence)**. Claims I couldn't check are marked **unverified**. Collective agreements weren't researched. I only note where a statute defers to them.

**Caveat.** This is product research, not legal advice. Statutes set minimums. Collective agreements, contracts and case law (especially CJEU case law on carry-over during sickness) often change the practical rule.

## The model being assessed (short)

A Policy (layers: Default, Country, Account) gives each leave Type an Allowance in whole or half Working days per Leave year. The Allowance is granted in full at the start of the year and pro-rated linearly by days employed. A Policy has one Leave year start date (day and month), the same for every worker. Days are counted against the Country's Working week. Carry-over has one cap and one expiry (1 to 11 months, or for good), plus "Protected days" for days missed through named Types, each with an expiry of 1 to 60 months. Parental leave is set per Arrival, in weeks or Working days, with a window and a maximum number of blocks. There are no hours yet, and the model knows nothing about a worker beyond Country, Account, Start date and Leaving date.

**Gap codes.** A = depends on seniority, age or other worker attributes · B = earned over time, or waiting periods · C = per-worker leave year, or earned in one period and taken in the next · D = counted in a unit other than Working days · E = carry-over needing more than one expiry, an expiry of 12+ months outside Protected days, or different rules for statutory and extra days · F = varies by region · G = needs hours · H = per-event leave, rolling periods, multi-year cycles · I = minimum blocks, consecutive-day rules, seasonal windows.

## Summary

| Country     | A   | B   | C   | D   | E   | F   | G   | H   | I   | Fits today                                                                                                                                     |
| ----------- | --- | --- | --- | --- | --- | --- | --- | --- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Netherlands | –   | (✓) | –   | –   | ✓   | –   | ✓   | ✓   | (✓) | Calendar Leave year, linear pro-rating, 6-month expiry of statutory days, sickness still accrues. Leave is defined in hours (4× weekly hours). |
| France      | ✓   | ✓   | ✓   | ✓   | ✓   | –   | (✓) | ✓   | ✓   | 1 June Leave year as a fixed date. The 15-month sickness carry-over fits Protected days. Almost nothing else fits.                             |
| Brazil      | –   | ✓   | ✓   | ✓   | ✓   | –   | –   | ✓   | ✓   | Little: everything runs on each worker's hire anniversary, in calendar days.                                                                   |
| Japan       | ✓   | ✓   | ✓   | –   | ✓   | –   | ✓   | –   | (✓) | Working-day counting only.                                                                                                                     |
| South Korea | ✓   | ✓   | ✓   | –   | (✓) | –   | (✓) | –   | –   | Working-day counting; a 1-year use-it-or-lose-it rule (but per worker).                                                                        |
| Denmark     | –   | ✓   | (✓) | –   | ✓   | –   | ✓   | (✓) | ✓   | Fixed 1 Sept year, 5 days/week counting, a 4-month expiry, a 4-week sickness/maternity transfer (Protected days). Close.                       |
| Finland     | ✓   | ✓   | ✓   | ✓   | ✓   | –   | ✓   | ✓   | ✓   | Fixed 1 April earning year only.                                                                                                               |
| Belgium     | ✓   | ✓   | ✓   | (✓) | –   | –   | ✓   | ✓   | ✓   | Calendar year, 20 days, by 31 Dec, 24-month Protected days for sickness and maternity. Fits if prior-year earning is entered as the Allowance. |
| Austria     | ✓   | ✓   | ✓   | ✓   | ✓   | –   | ✓   | ✓   | ✓   | If a collective agreement moves the Urlaubsjahr to the calendar year: 25 days (5-day conversion) with no expiry under 2 years.                 |
| Italy       | –   | (✓) | –   | (✓) | ✓   | –   | –   | ✓   | ✓   | 4 weeks = 20 Working days per calendar year (if the CCNL uses a 5-day week).                                                                   |

✓ = needed for the statutory rule; (✓) = needed only in an edge case or where a collective agreement applies; – = not needed. F (regional variation) wasn't triggered by any of the private-sector statutes I read. None of them had regional rules on annual leave.

---

## Netherlands

Read: Burgerlijk Wetboek Boek 7 (BWBR0005290), consolidated version **2026-12-09**, from the official BWB XML repository ([manifest](https://repository.officiele-overheidspublicaties.nl/bwb/BWBR0005290/manifest.xml); human-readable at [wetten.overheid.nl/BWBR0005290](https://wetten.overheid.nl/BWBR0005290), which blocked automated fetches). Wet arbeid en zorg (BWBR0013008), version **2025-01-01**. Vacation rules last substantively reformed 1 Jan 2012 (Stb. 2011/318).

1. **Amount and unit.** At least **4 × the agreed weekly working time** per year. Where working time is agreed per year, the equivalent ([BW 7:634](https://wetten.overheid.nl/BWBR0005290) lid 1). The unit is time (hours), not days. → **G**.
2. **Earning.** Earned "over" each year in which the worker had a right to wages. A partial year gives a proportional share (7:634 lid 2). Earning continues during sickness and maternity/adoption leave (7:635 lid 1 d, lid 2 and 3). No waiting period, and **no seniority or age increase in statute**. A CAO may calculate per whole month for leavers (7:634 lid 3). Linear pro-rating fits (B only at the edge).
3. **Leave year.** The calendar year: lapse and prescription run from "het kalenderjaar waarin de aanspraak is verworven" (7:640a, 7:642). Fits.
4. **Carry-over and expiry.** **Statutory minimum** days lapse **6 months after the end of the calendar year** of accrual, unless the worker was reasonably unable to take them. A written agreement may lengthen this in the worker's favour (7:640a). **Extra-statutory** days don't lapse: the claim is **time-barred 5 years** after the end of the year (7:642). Days above the minimum may be traded or treated differently by written agreement (7:635 lid 5, 7:640 lid 2). → **E**: two expiries for one Type.
5. **Blocks and timing.** The employer sets dates according to the worker's wishes unless there are weighty reasons. Where there are such reasons, the worker may on request still take **two consecutive weeks, or twice one week** (7:638 lid 2–3). Sickness during a fixed holiday doesn't count as holiday (7:638 lid 8). No season. Weak **I**.
6. **Other.** _Calamiteiten- en ander kort verzuimverlof_: "a short, fairly calculated time" for births, deaths and similar events (WAZO art. 4:1) → **H**, with no fixed number. _Short-term care leave_: up to **2 × weekly hours in each period of 12 consecutive months, starting on the first day leave is taken** ([WAZO 5:2](https://wetten.overheid.nl/BWBR0013008)). _Long-term care leave_: 6 × weekly hours per rolling 12 months (5:10) → **G + H** (rolling window). _Parental leave_: 26 × weekly hours per child (6:2) → **G**, otherwise fits the Arrival model. Birth leave: 1 × weekly hours within 4 weeks of the birth (4:2).

## France

Read: Code du travail via [code.travail.gouv.fr](https://code.travail.gouv.fr/code-du-travail/l3141-3) (the Labour Ministry's official mirror of Legifrance; legifrance.gouv.fr returned 403). Article versions as shown: L3141-3 (10/08/2016), L3141-5 (**24/12/2025**), L3141-5-1 and L3141-19-1 to 19-3 (**24/04/2024**, loi n° 2024-364 of 22 April 2024), L3142-4 (14/06/2026).

1. **Amount and unit.** **2.5 jours ouvrables per month** of actual work, capped at **30 jours ouvrables** ([L3141-3](https://code.travail.gouv.fr/code-du-travail/l3141-3)). Jours ouvrables means Mon–Sat → **D**. 4 weeks or 24 days of work count as a month (L3141-4). Fractions round **up** (L3141-7).
2. **Earning.** Monthly accrual (**B**). Periods treated as work include paid leave, maternity, paternity, adoption, and work accidents or occupational illness (L3141-5). **Since the 2024 law, non-occupational sickness accrues 2 jours ouvrables/month, capped at 24 per reference period** (L3141-5 7°, [L3141-5-1](https://code.travail.gouv.fr/code-du-travail/l3141-5-1)). This applies retroactively from 1 Dec 2009, with a 2-year limitation window (NOTA). So a sick month earns 2, a worked month 2.5 → **B, H**. Leave can be taken from hiring (L3141-12). Collective agreements may add days for **age, seniority or disability** (L3141-10 2°) → **A**. The statute itself adds **2 days per dependent child** for workers under 21, and for older workers within the 30-day cap (L3141-8) → **A**.
3. **Reference period.** Unless an agreement says otherwise, earning runs from **1 June** (1 April in sectors using a _caisse de congés_) ([R3141-4](https://code.travail.gouv.fr/code-du-travail/r3141-4)). Taking happens in a period that always includes **1 May–31 Oct** (L3141-13). So days earned June–May are mostly taken from the following May → **C** (earn in one period, take in the next).
4. **Carry-over and expiry.** The Code sets no general carry-over (CA-driven; annualised-hours agreements may carry to 31 Dec of the following year, L3141-22). **Sickness**: days a worker couldn't take because of illness or accident get a **15-month carry-over period starting when the employer informs the worker after return** ([L3141-19-1](https://code.travail.gouv.fr/code-du-travail/l3141-19-1), 19-3). After a year or more of absence, it starts at the end of the reference period (19-2). Agreements may lengthen it (L3141-21-1). The 15 months fit Protected days, but the start date is the information date, not the year end → partial **E**.
5. **Blocks and timing.** At most **24 jours ouvrables at once** (L3141-17). A leave of 12 days or less must be continuous (L3141-18). The main leave over 12 days may be split with consent, but one fraction must be **at least 12 continuous jours ouvrables** (L3141-19). Without an agreement, that fraction falls **1 May–31 Oct**. **Fractionnement bonus: +2 days if at least 6 days of the main leave are taken outside 1 May–31 Oct, +1 for 3–5 days**. The 5th week doesn't count, and the bonus can be waived individually (L3141-23; numbered as on the mirror). → **I** (minimum block, window, and a bonus derived from booking pattern).
6. **Other.** Per-event leave in **jours ouvrables**: marriage or PACS 4, child's marriage 1, birth 3, adoption 3, death of a child 12 (14 if under 25), death of spouse, parent or sibling 3, child's disability or serious illness diagnosis 10. Collective agreements may grant more ([L3142-4](https://code.travail.gouv.fr/code-du-travail/l3142-4)) → **H**, **D**. Many details (reference period, splitting, order of departures) defer to agreements (L3141-10, -15, -21). Part-time workers earn the same 2.5 days/month (case law; not re-read here: **unverified**). Counting in _jours ouvrés_ instead of _ouvrables_, which many employers do, is case-law practice, not statute (**unverified** here).

## Brazil

Read: CLT (Decreto-Lei 5.452/1943) on [planalto.gov.br](https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452.htm), arts. 129–149 (as redacted by DL 1.535/1977 and Lei 13.467/2017, the 2017 labour reform). Art. 473 was beyond the page length I could load: **(secondary, lower confidence)**, from Senate-hosted legislation extracts and commentary.

1. **Amount and unit.** **30 dias corridos (calendar days)** after each 12-month period, if the worker had no more than 5 unjustified absences. **24** days for 6–14 absences, **18** for 15–23, **12** for 24–32 (art. 130). Absences can't be deducted from the leave itself (130 §1). → **D**, plus an attendance scale.
2. **Earning.** Earned per **12-month período aquisitivo from the contract start** (art. 130 caput) → **B, C**. Justified absences don't count (maternity, INSS-certified sickness or accident, art. 473 events: art. 131). The right is **lost**, and a new acquisition period starts, after e.g. more than 30 days of paid leave, or **receiving accident/sickness benefits for over 6 months**, even if intermittent (art. 133) → **H**. On termination, pro-rata at 1/12 per month (art. 146–147).
3. **Leave year.** Per worker: grant within the **12 months after** each acquisition period (período concessivo, art. 134 caput) → **C**.
4. **Carry-over and expiry.** The leave doesn't simply lapse. If not granted in the concession period, the employer **pays double** (art. 137) and a court may set the dates. No cap or expiry fits the model's semantics → **E**. The worker may sell **1/3** of the days (abono pecuniário, art. 143).
5. **Blocks and timing.** The employer chooses the timing (art. 136). With the worker's consent, up to **3 periods: one ≥ 14 calendar days, the others ≥ 5 each** (art. 134 §1, Lei 13.467/2017). Leave may not **start in the 2 days before a holiday or weekly rest day** (134 §3). At least 30 days' written notice (art. 135). Collective holidays: up to 2 periods, each ≥ 10 days (art. 139 §1). → **I**.
6. **Other.** Art. 473 (**secondary, lower confidence**): up to 2 consecutive days for the death of a spouse, parent, child or sibling, up to 3 consecutive days for marriage, and other per-event absences. Whether these are calendar or working days is disputed in the commentary → **H**. Sick pay: first 15 days by the employer, then INSS (not re-read: **unverified**).

## Japan

Read: Labour Standards Act (労働基準法, Act No. 49 of 1947) art. 39 and art. 115 via the [e-Gov law API](https://laws.e-gov.go.jp/law/322AC0000000049) (current consolidated text, December 2026). The 5-day obligation (art. 39(7)) dates from the April 2019 Work Style Reform. The 2020 prescription reform made wage claims 5 years but left "other claims", including leave, at 2.

1. **Amount and unit.** **10 working days (労働日)** after 6 months' continuous service with **≥ 80% attendance** (art. 39(1)). Then, per year of service counted from the 6-month date, add 1, 2, 4, 6, 8, then **10** days, giving 11, 12, 14, 16, 18 and **20 days from 6.5 years** (39(2) table) → **A, B**. Unit: working days (fits). Part-timers with few weekly days get proportional days set by ministerial ordinance (39(3); the table is in the Enforcement Regulations, **not read**) → **G**.
2. **Earning.** Waiting period of 6 months, then granted in full at each **base date (基準日)** on the worker's own 6-month anniversary cycle → **B, C**. A year with under 80% attendance means **no grant for the following year** (39(2) proviso) → **H**-like. Occupational injury or illness, childcare and family-care leave, and maternity leave count as attendance (39(10)).
3. **Leave year.** Per worker, from hire + 6 months (39(2), (7)) → **C**. (Administrative unification to a common date is MHLW guidance: **unverified** here.)
4. **Carry-over and expiry.** Claims **prescribe after 2 years** (art. 115: "other claims", 2 years) → **E** (expiry over 12 months for all days).
5. **Blocks and timing.** The worker chooses timing. The employer may change it only if the business would be disrupted (39(5)). By a labour-management agreement, the employer may schedule days beyond 5 (39(6)). **The employer must designate 5 days within 1 year of each base date** for workers granted 10 or more days, minus days already taken (39(7)–(8)) → a per-worker "must take" target. No minimum block. **Hourly leave**: up to **5 days' worth** may be taken in hours under a labour-management agreement (39(4)) → **G**.
6. **Other.** The LSA sets no statutory paid sick leave and no bereavement or marriage leave. These come from work rules (就業規則) or agreements (I searched art. 39 and its context only: **not exhaustively verified**).

## South Korea

Read: Labor Standards Act (근로기준법) on [law.go.kr](https://www.law.go.kr/법령/근로기준법), version **in force 2026-12-10** (Act No. 21784, amended 2026-06-09). Arts. 11, 18, 60, 61, 62. Art. 60(6) was amended 2024-10-22 and 2026-02-19. The first-year expiry rule in art. 60(7) dates from 2020-03-31.

1. **Amount and unit.** **15 days** for a worker with **≥ 80% attendance in a year** (art. 60(1)). Under 1 year, or under 80% attendance: **1 day per month of perfect attendance** (60(2)) → **A, B**. From 3 years' service, **+1 day per 2 years beyond the first year, capped at 25** (60(4)) → **A**. Unit: days (working days; fits).
2. **Earning.** Monthly in year one (B), then a yearly grant tied to prior-year attendance. Occupational injury, maternity leave, childcare leave, and hours cut under reduced-hours schemes count as attendance (60(6)). Workers under **15 hours/week** on average are excluded (art. 18(3)) → **G**. The Act applies to workplaces with **5+ regular employees** (art. 11). Which provisions apply to smaller ones is set by Enforcement Decree, **not read**. Art. 60 is commonly said not to apply to them: **unverified**. An Account-level Policy could express that.
3. **Leave year.** The statute counts years of continuous service, i.e. **each worker's hire anniversary** → **C**. Accounting-year administration is ministry practice: **unverified**.
4. **Carry-over and expiry.** Leave **expires if not used within 1 year**. First-year monthly days expire **at the end of the first year of service** (60(7), 2020 amendment) → two expiry rules on per-worker dates. If the employer made unused leave impossible, it doesn't expire (60(7) proviso). If the employer follows the written **use-promotion procedure** (notices at 6 months/10 days and 2 months before expiry; shorter for first-year days), it owes no compensation (art. 61). By written agreement with worker representatives, leave days can be substituted for specific working days (art. 62).
5. **Blocks and timing.** The worker chooses timing. The employer may change it for serious business disruption (60(5)). No minimum blocks.
6. **Other.** The LSA sets no statutory private-sector paid sick leave. Per-event leave (e.g. spouse's childbirth leave) sits in the Equal Employment Opportunity and Work-Family Balance Assistance Act: **not read**.

## Denmark

Read: Ferieloven, **LBK nr 152 af 20/02/2024** ([retsinformation.dk/eli/lta/2024/152](https://www.retsinformation.dk/eli/lta/2024/152)), marked **Gældende** on the 16 Dec 2026 printout. The printout lists a later amendment, **LOV nr 715 af 20/06/2025 § 7, which I did not read**. Concurrent-holiday regime (samtidighedsferie) from Act 60 of 30 Jan 2018, fully in force 1 Sept 2020.

1. **Amount and unit.** **5 weeks** per ferieår (§ 4), earned at **2.08 days per month** of employment (0.07 per day for under a month, § 5(1)). Taken as **5 days per week**, "in the same way as the work is scheduled". Non-working days and rota days count proportionally (§ 6(2)) → fits the Working week for full-timers. Part-time and rota workers → **G**.
2. **Earning.** Monthly accrual (**B**). No accrual in unpaid sickness, parental leave or other unpaid leave (§ 5(2)), except **sygeferiegodtgørelse**: workers without full sick pay accrue from the **2nd sick day of each sickness period**, and from the 1st day after 52 sickness periods in a ferieår, so that **at least 4 weeks** are earned (§ 5(3)–(4)) → **H** (count of sickness spells). By agreement, holiday can be taken **in advance** (forskud) and netted off later (§ 7). A worker may always take 5 weeks a year, unpaid where unearned (§ 15). So "granted upfront" fits only if unpaid days are acceptable.
3. **Leave year.** Ferieår **1 Sept–31 Aug** (§ 4). The **taking period** is the ferieår plus **4 months, to 31 Dec** (§ 6(1)) → fixed for all workers. Fits as Leave year 1 Sept with a 4-month expiry. (C only in the sense that earning and taking overlap.)
4. **Carry-over and expiry.** Days **beyond 4 weeks** (the 5th week) may be **transferred by written agreement** to the next taking period, agreed by 31 Dec (§ 21) → **E** (different rule for the 5th week). Up to **4 weeks** missed through **sickness, maternity or other obstacles** (§§ 12–14) **transfer automatically** to the next taking period (§ 22) → fits Protected days at about 16 months. Unused 5th-week days are paid out after the period (§ 24). If an obstacle lasts through the following period, payment is possible (§ 25).
5. **Blocks and timing.** The worker is entitled to **3 consecutive weeks (hovedferie) in 1 May–30 Sept** (§ 8(2)) and to at least 4 weeks placed in the ferieår (§ 8(1)). Other days in blocks of **at least 5 days**, unless operations require single days (§ 8(3)). Notice: 3 months for hovedferie, 1 month otherwise (§ 9(2)). Individual agreements can't cut hovedferie below 10 days (§ 3(6)) → **I**.
6. **Other.** Sickness during holiday: **replacement holiday after 5 sick days in total in the same ferieår**, pro-rated for part-year employment (§ 12(2)) → **H**. Most of the Act may be varied by a representative **collective agreement** (§ 3(3)). The common "6th holiday week" (feriefridage) comes from agreements, not statute.

## Finland

Read: Vuosilomalaki 162/2005 (consolidated) via the [Finlex open-data API](https://opendata.finlex.fi/finlex/avoindata/v1/akn/fi/act/statute-consolidated/2005/162) ([Finlex page](https://www.finlex.fi/fi/lainsaadanto/2005/162)). The amendments it lists run up to **742/2025 (in force 1.1.2026, § 37)**. § 7 a (top-up days after sickness) was added by 346/2019, in force 1.4.2019.

1. **Amount and unit.** **2.5 arkipäivää** per full earning month; **2** if employment has lasted **under a year by 31 March** (§ 5). Partial days round up. Arkipäivä means **every day except Sunday** and listed holidays (§ 4(3)): Mon–Sat → **D**, and **A/B** (the rate depends on tenure at a fixed date). Full year: 24 or 30 days.
2. **Earning.** A month counts as a **full earning month** if it contains **≥ 14 days at work**. For workers on few days, **≥ 35 hours** (§ 6) → **B, G**. Treated as work: maternity and parental leave up to 156 days each per birth, **sickness or accident up to 75 working days per earning year** (or per spell if it continues past the year end), layoffs up to 30 days at a time, and others (§ 7) → **H**. If sickness pushes a full year's leave **below 24 days**, the worker gets **top-up days** (§ 7 a) → **H**. Workers working under 14 days or 35 hours in every month get **2 days of unpaid "vapaa" per month** plus 9% or 11.5% holiday compensation instead (§§ 8, 16) → **G**.
3. **Leave year.** Earning year (lomanmääräytymisvuosi) **1 April–31 March** (§ 4(1)). Leave is taken in the following **lomakausi, 2 May–30 Sept** (§ 4(2)) and up to the next lomakausi → **C** (fixed dates for everyone, but earned in one period and taken in the next).
4. **Carry-over and expiry.** **Summer leave of 24 days** must be in the lomakausi. The rest (winter leave) must be given **by the start of the next lomakausi** (§ 20(2)). By agreement, leave may be placed from 1 Jan of the lomakausi year to before the next lomakausi, and days beyond 12 **within a year after the lomakausi ends** (§ 21). **Säästövapaa (saved leave)**: days **beyond 18** may be saved by agreement, and the worker **has a right** to save days **beyond 24**, to be taken in calendar year(s) the worker chooses, with **no statutory expiry** (§ 27) → **E**. Sickness-postponed leave goes to the lomakausi of the next calendar year at the latest, otherwise it's paid out (§ 26). Leave displaced by maternity or paternity leave: within **6 months after the leave ends** (§ 24(2)) → fits Protected days.
5. **Blocks and timing.** Summer and winter leave are each given **continuously**, unless the part of summer leave over **12 arkipäivää** must be split for operational reasons (§ 20(2)). Splitting the part over 12 days by agreement (§ 21(1)). The employer may not start leave on a day off if that shortens it, and leave parts of 3 days or less may not land on rota days off without consent (§ 24) → **I**.
6. **Other.** Incapacity at the start of leave → postponement. Incapacity during leave → days **beyond 6 "own-risk" days** postponed, without cutting below 4 weeks (§ 25) → **H**. National collective agreements may deviate on the lomakausi, splitting beyond 12 days, säästövapaa and time treated as work (§ 30).

## Belgium

Read: Arrêté royal du 30 mars 1967 (general implementing rules of the coordinated holiday laws of 28 June 1971), consolidated on [eJustice/Justel, NUMAC 1967033001](https://www.ejustice.just.fgov.be/eli/arrete/1967/03/30/1967033001/justel). It includes AR 2023-02-08 (24-month carry-over, in force 1 Jan 2023). FPS Employment news on the [loi du 17 juillet 2023](https://emploi.belgique.be/fr/actualites/nouvelles-regles-sur-lincapacite-de-travail-du-travailleur-pendant-les-vacances) (sickness during holiday, in force 1 Jan 2024). The lois coordonnées themselves were **not read**. The articles cited below are from the AR. Blue-collar (ouvrier) rules sit in arts. 4–37 and white-collar (employé) rules in arts. 38–62. I read mainly the employé and common rules.

1. **Amount and unit.** Employés: **2 days per month** of work (or assimilated absence) in the **previous calendar year**, capped at **4 weeks** (art. 60). In the general table, **231+ days worked or assimilated gives 20 days**, "expressed in a 5-day full-time week", down to 0 for 0–9 days (art. 35 § 1). The conversion formula **A × 5/R × Q/S** uses the worker's **weekly days (R)** and **weekly hours (Q)** against a reference person's hours (S) → **G**. Half days are **forbidden** except in listed cases (art. 64 6°). That's stricter than the model.
2. **Earning.** Entitlement depends on work in the **exercice de vacances, the calendar year before** the vacation year (art. 3) → **B, C**. Sickness, accidents, maternity, paternity and adoption count as work, among others (art. 41). **Supplementary ("European") holidays** let starters and returners take up to 4 weeks in their first year, based on current work: a 3-month "période d'amorçage", then 2 days per month (art. 3bis, 62quinquies). Paid in advance and deducted from the next year's holiday pay → **A, B**.
3. **Leave year.** The **calendar year** (année de vacances) after the exercice (art. 3). Fits as a fixed 1 January date, but the Allowance depends on last year's record.
4. **Carry-over and expiry.** Leave must be granted **within 12 months after the end of the exercice**, i.e. by 31 Dec of the vacation year (art. 64 1°). Days missed through **illness, accident, maternity, paternity, adoption and similar suspensions** (art. 16/41 causes listed) must be taken **within 24 months after the end of the vacation year** (art. 64 1°/1, art. 66 b, since 2023) → fits Protected days at 24 months. Other obstacles (military service, civic duties and so on): within 12 months (art. 66 a). Unused days are otherwise paid out by 31 Dec (art. 67, 67bis).
5. **Blocks and timing.** At least **one continuous week** in any case. Unless the worker asks otherwise, **2 continuous weeks (3 for workers under 18) between 1 May and 31 Oct** (art. 64 3°–4°) → **I, A** (age). Parents preferably get school holidays (64 2°). A worker aged 18+ may ask to add the 3rd week, and anyone the 4th (art. 65). Dates and splitting are set by **joint committee (commission paritaire)**, then works council, then company or individual agreement (art. 63).
6. **Other.** Since **1 Jan 2024** (loi du 17 juillet 2023), sick days during holiday become sick days. The worker keeps them for later, but the vacation period isn't automatically extended (FPS Employment news) → **H**. Per-event leave (_petits chômages_) is set by AR of 28 Aug 1963 and joint committees: **not read, unverified**. Blue-collar holiday pay runs through ONVA/RJV.

## Austria

Read: Urlaubsgesetz (BGBl. 390/1976, Gesetzesnummer 10008376), consolidated as of **2026-12-16** via the [RIS open-data API](https://data.bka.gv.at/ris/api/v2.6/Bundesrecht?Applikation=BrKons&Gesetzesnummer=10008376) ([RIS page](https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10008376) returned 503). § 2 in force from 2013-01-01, § 4 from 2012-03-28, § 16 from 2023-11-01.

1. **Amount and unit.** **30 Werktage**, rising to **36 Werktage after 25 years of service** (§ 2(1)) → **A**. Werktage means Mon–Sat → **D**. "25 working days" for a 5-day week is the conventional conversion; **it isn't in the statute** (unverified as a legal rule). Prior service with other employers, schooling and self-employment count toward the 25 years, with caps of 5 years and 2 further years (§ 3) → **A**.
2. **Earning.** In the **first 6 months** of the first working year, leave accrues **in proportion to service**. After 6 months, in full. From the second year, the **full entitlement arises at the start of each working year** (§ 2(2)) → **B** (waiting period, then upfront). Unpaid periods don't reduce it unless a law says so (§ 2(2)).
3. **Leave year.** The **Arbeitsjahr**, i.e. each worker's **hire anniversary** (§ 2(1)) → **C**. A collective agreement, works agreement or (without a works council) written individual agreement may switch to the **calendar year or another fixed year**. It may then give **1/12 per started month** to joiners who haven't completed the waiting time, and the higher 6th-week rate from the calendar year in which most of the anniversary year falls (§ 2(4)).
4. **Carry-over and expiry.** Leave is time-barred **2 years after the end of the Urlaubsjahr** in which it arose. That's extended by any **Karenz** (parental leave) period (§ 4(5)) → **E** (2-year expiry for all days, so up to 3 years after accrual; parental extension).
5. **Blocks and timing.** Dates are agreed, so that leave can be used by the end of the Urlaubsjahr if possible (§ 4(1)). Leave may be taken **in two parts, one of at least 6 Werktage** (§ 4(3)). In practice it's commonly split further by agreement: **unverified**. Where a works council exists and the worker gives 3 months' notice of a block of at least 12 Werktage, a dispute procedure applies (§ 4(4)) → **I**.
6. **Other.** Sickness during holiday lasting **more than 3 calendar days** isn't counted as holiday (§ 5) → **H**. **Pflegefreistellung** (care leave): up to **one regular weekly working time per Arbeitsjahr**, plus a **second week** for a sick child under conditions (§ 16) → **G, C, H**. The statute can't be cut by contract, collective agreement or works agreement unless the Act allows it (§ 12). Per-event paid leave ("wichtige persönliche Gründe") is mostly specified in collective agreements: **not researched**. Sick pay scaling by seniority per working year (EFZG / AngG § 8) is **not re-read: unverified**.

## Italy

Read: D.lgs. 8 aprile 2003 n. 66, art. 10 (as amended by D.lgs. 213/2004); Codice civile art. 2109; L. 53/2000 art. 4; L. 104/1992 art. 33. All on [normattiva.it](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2003-04-08;66~art10), current versions.

1. **Amount and unit.** **At least 4 weeks** of paid leave per year ([D.lgs. 66/2003 art. 10](https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2003-04-08;66~art10) c.1). The unit is **weeks**. Whether that is 20 or 24 days depends on the CCNL's 5- or 6-day week → (**D**) depending on the agreement. CCNLs commonly grant more, plus ex-festività and ROL hours (**not researched**).
2. **Earning.** The statute says nothing about monthly accrual. Monthly maturation (1/12 per month) is CCNL practice: **unverified** → (**B**). The Constitutional Court struck the "after one year of service" condition from c.c. 2109 (sent. 66/1963).
3. **Leave year.** The "anno di maturazione" (art. 10). The statute doesn't fix the calendar year (CCNL-defined: **unverified**).
4. **Carry-over and expiry.** **At least 2 weeks in the year of accrual** (consecutive if the worker asks). The **other 2 weeks within the 18 months after the end of the year of accrual**, unless the CCNL provides otherwise (art. 10 c.1) → **E** (18-month expiry for half the allowance, in-year use for the other half). The 4-week minimum can't be paid out except on termination (c.2).
5. **Blocks and timing.** 2 weeks **consecutive on the worker's request**, within the year (art. 10) → **I**. Leave is "possibly continuous", at a time the employer sets taking both sides' interests into account, with prior notice (c.c. 2109). Sickness during holiday suspends it (Corte cost. 616/1987, noted on c.c. 2109).
6. **Other.** **3 paid working days per year** for the death or documented serious illness of a spouse, relative to the 2nd degree, or cohabitant (L. 53/2000 art. 4 c.1) → **H** (yearly per-event pool). Up to 2 years' unpaid leave for serious family reasons, continuous or split (art. 4 c.2). **3 paid days per month** to assist a relative with a serious disability (L. 104/1992 art. 33 c.3) → **H** (monthly pool). Marriage leave (15 days) comes from CCNLs and pre-war decrees: **not read**. Most detail defers to CCNLs.

---

## What working patterns would unlock

Per-worker hours (contracted hours per week, and days per week) would close these gaps:

- **Netherlands:** the core entitlement (4 × weekly hours) and every WAZO leave (short-term care 2×, long-term care 6×, parental 26×, birth 1× weekly hours). With hours, NL fits almost fully. The remaining gaps are the second expiry for extra days (E) and rolling 12-month care windows (H).
- **Belgium:** the art. 35 conversion (A × 5/R × Q/S) for part-timers. The model would still need last year's employment (C) to size the Allowance.
- **Denmark:** "5 days a week, the way work is scheduled", with proportional counting of non-working and rota days, for part-timers.
- **Finland:** the 35-hour full-month rule for workers on few days, and the § 8 regime for workers under 14 days or 35 hours.
- **Japan:** proportional grants for part-timers with few weekly days, and hourly leave up to 5 days a year.
- **South Korea:** the exclusion of workers under 15 hours/week.
- **Austria:** Pflegefreistellung measured in "regular weekly working time".
- **France:** marginal. Leave is counted in jours ouvrables regardless of part-time hours.

Hours don't fix seniority (A), anniversary years (C), Mon–Sat counting (D), multi-expiry carry-over (E) or block rules (I).

## Gaps ranked by how many countries need them

Counting a full ✓ in the summary table (edge cases in brackets):

1. **B, earned over time or waiting periods:** 8 (FR, BR, JP, KR, DK, FI, BE, AT) + 2 edge (NL, IT).
2. **E, multi-expiry or long carry-over:** 8 (NL, FR, BR, JP, DK, FI, AT, IT) + 1 edge (KR). Expiries over 12 months for all days: JP 2 y, AT 2 y, IT 18 m. Two-tier: NL 6 m statutory and 5 y extra; DK 4-week and 5th-week rules; FI indefinite säästövapaa.
3. **C, per-worker year, or earn now and take later:** 7 (FR, BR, JP, KR, FI, BE, AT) + 1 edge (DK). Hire-anniversary years: BR, JP, KR, AT (default). Earn-then-take on fixed dates: FR, FI, BE.
4. **I, blocks, windows, splitting bonuses:** 7 (FR, BR, DK, FI, BE, AT, IT) + 2 edge (NL, JP). A summer window is mandated in FR (1 May–31 Oct), DK (1 May–30 Sept), FI (2 May–30 Sept) and BE (1 May–31 Oct).
5. **H, per-event leave, rolling windows, multi-year cycles:** 7 (NL, FR, BR, FI, BE, AT, IT) + 1 edge (DK). Sickness-during-holiday own-risk thresholds (DK 5 days, FI 6, AT over 3) are a recurring pattern.
6. **A, seniority, age, attendance or other attributes:** 6 (FR, JP, KR, FI, BE, AT).
7. **G, hours:** 6 (NL, JP, DK, FI, BE, AT) + 2 edge (FR, KR).
8. **D, a unit other than Working days:** 4 (FR, BR, FI, AT, all Mon–Sat or calendar days) + 2 edge (BE half-day ban, IT weeks).
9. **F, regional:** 0 in the statutes read.

## Claims I could not verify

- KR: whether art. 60 applies to workplaces with 4 or fewer employees (Enforcement Decree not read). Whether ministry practice allows accounting-year administration.
- JP: the part-time proportional grant table (Enforcement Regulations not read). Whether MHLW guidance allows a uniform base date.
- BR: art. 473 day counts, from secondary sources only. Whether the days are calendar or working days is disputed. INSS sick-pay rule not re-read.
- AT: "25 Arbeitstage" is a conversion, not statutory text. Splitting into more than two parts by agreement. Sick-pay seniority scale (EFZG/AngG) not re-read.
- BE: the lois coordonnées of 28 June 1971 not read directly. Petits chômages not read. Ouvrier-specific provisions (arts. 4–37) only skimmed.
- FR: part-time accrual and the _jours ouvrés_ practice (case law, not read).
- IT: monthly accrual and the calendar-year leave year (CCNL practice). Marriage leave.
- DK: amendment LOV 715 of 20/06/2025 § 7 not read.
- Collective agreements weren't researched anywhere.

## Sources

- NL: Burgerlijk Wetboek Boek 7, arts. 7:634–7:645, BWBR0005290 version 2026-12-09: https://wetten.overheid.nl/BWBR0005290 (read via https://repository.officiele-overheidspublicaties.nl/bwb/BWBR0005290/2026-12-09_0/xml/BWBR0005290_2026-12-09_0.xml). Wet arbeid en zorg, BWBR0013008 version 2025-01-01: https://wetten.overheid.nl/BWBR0013008
- FR: Code du travail L3141-1 to L3141-23, R3141-4, L3142-4: https://code.travail.gouv.fr/code-du-travail/l3141-3 (and sibling URLs). Canonical: https://www.legifrance.gouv.fr/codes/section_lc/LEGITEXT000006072050/LEGISCTA000033020517/. Loi n° 2024-364 of 22 April 2024.
- BR: CLT arts. 129–149: https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452.htm. Art. 473 (secondary): https://legis.senado.leg.br/sdleg-getter/documento?dm=4064110
- JP: Labour Standards Act arts. 39, 115: https://laws.e-gov.go.jp/law/322AC0000000049
- KR: Labor Standards Act arts. 11, 18, 60–62 (effective 2026-12-10): https://www.law.go.kr/법령/근로기준법
- DK: Ferieloven, LBK nr 152 af 20/02/2024: https://www.retsinformation.dk/eli/lta/2024/152
- FI: Vuosilomalaki 162/2005: https://www.finlex.fi/fi/lainsaadanto/2005/162 (read via https://opendata.finlex.fi/finlex/avoindata/v1/akn/fi/act/statute-consolidated/2005/162)
- BE: AR du 30 mars 1967: https://www.ejustice.just.fgov.be/eli/arrete/1967/03/30/1967033001/justel. FPS Employment, sickness during holidays (loi du 17 juillet 2023): https://emploi.belgique.be/fr/actualites/nouvelles-regles-sur-lincapacite-de-travail-du-travailleur-pendant-les-vacances
- AT: Urlaubsgesetz §§ 2–5, 12, 16: https://www.ris.bka.gv.at/GeltendeFassung.wxe?Abfrage=Bundesnormen&Gesetzesnummer=10008376 (read via https://ogd.ris.bka.gv.at/Dokumente/Bundesnormen/NOR40144614/NOR40144614.html and sibling documents)
- IT: D.lgs. 66/2003 art. 10: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2003-04-08;66~art10. Codice civile art. 2109: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:regio.decreto:1942-03-16;262:2~art2109. L. 53/2000 art. 4: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:2000-03-08;53~art4. L. 104/1992 art. 33: https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:legge:1992-02-05;104~art33
