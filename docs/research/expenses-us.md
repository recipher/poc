# What do US rules say about a Worker claiming costs back?

Research for [US expense rules, federal and state](https://github.com/recipher/poc/issues/1738), under [Map: Expenses v1](https://github.com/recipher/poc/issues/1735). Checked on 2 January 2027.

**Region** here means a US state or the District of Columbia. US law speaks of employees, not **Workers**: everything below is about employees on a US payroll. "Payor" is the IRS's word for whoever pays the **Expense** (the employer, its agent or a third party).

## The answer in brief

- **Federal law sets no general duty to reimburse, and no minimum rate.** It only stops unpaid costs from taking pay below the minimum wage or overtime due ([29 CFR 531.35][531]).
- **The duty to reimburse belongs to Regions, and it is not a figure.** California, Illinois, Montana, North Dakota, South Dakota and New Hampshire require necessary or requested costs to be met. DC and Massachusetts cover travel; Iowa covers authorised costs; New York enforces what was agreed; Seattle has a city rule. None of the texts read sets a rate per mile or per day. Some let the employer's written policy limit the amount (Illinois); others don't (California).
- **Tax-free mileage is 76.5 cents a mile from 1 January 2027** ([Notice 2027-2][n2702]), at any distance, with no yearly threshold. It is the third rate in twelve months: 72.5 cents from 1 January 2026, then 76 cents from 1 July 2026 in an unscheduled change.
- **Tax-free travel allowances** follow GSA's figures by place, month and US fiscal year (1 October to 30 September), or the simpler IRS high-low pair: $329 and $230 a day.
- **The ceilings apply to allowances only.** A cost repaid at what it actually was, with its evidence, is tax-free at any amount.
- **Being tax-free depends on the process as well as the amount.** Without evidence given in a reasonable time (60 days is the safe harbour), the whole payment becomes wages, not just a part above a figure.
- **Receipts** are needed for lodging at any amount, and for anything else of $75 or more.

## Figures in force on 2 January 2027

| What                                           | Figure                                    | Applies from              | Source                          |
| ---------------------------------------------- | ----------------------------------------- | ------------------------- | ------------------------------- |
| Business mileage, car, van or pickup           | $0.765 a mile                             | 1 Jan 2027                | [Notice 2027-2][n2702]          |
| The same, before that                          | $0.76 a mile                              | 1 Jul to 31 Dec 2026      | [Announcement 2026-11][irb2629] |
| The same, before that                          | $0.725 a mile                             | 1 Jan to 30 Jun 2026      | [Notice 2026-10][n2610]         |
| Motorcycle (GSA only, for federal staff)       | $0.745 a mile                             | 1 Jan 2027                | [GSA mileage][gsamil]           |
| Private aircraft (GSA only, for federal staff) | $1.91 a mile                              | 1 Jan 2027                | [GSA mileage][gsamil]           |
| High-low, high-cost locality                   | $329 a day, $86 of it meals               | 1 Oct 2026 to 30 Sep 2027 | [Notice 2026-60][n2660]         |
| High-low, anywhere else in the contiguous US   | $230 a day, $74 of it meals               | 1 Oct 2026 to 30 Sep 2027 | [Notice 2026-60][n2660]         |
| Transport industry meals                       | $80 inside the contiguous US, $86 outside | 1 Oct 2026                | [Notice 2026-60][n2660]         |
| Incidentals only (a deduction, not for payors) | $5 a day                                  | 1 Oct 2026                | [Notice 2026-60][n2660]         |
| GSA standard lodging                           | $113 a night                              | 1 Oct 2026 to 30 Sep 2027 | [Federal Register][fr27]        |
| GSA standard meals and incidentals             | $68 a day                                 | 1 Oct 2026 to 30 Sep 2027 | [Federal Register][fr27]        |
| GSA meals and incidentals, the tiers           | $68, $74, $80, $86, $92                   | 1 Oct 2026 to 30 Sep 2027 | [GSA M&IE][mie]                 |

295 areas have a GSA lodging figure above the standard, and many change by month ([Federal Register][fr27], [GSA API][api]).

**What is announced next.** Nothing newer than these was found. On past practice, the next GSA rates come in August or September 2027, for 1 October ([GSA API][api] says mid-August); the next IRS per diem notice in September 2027; and the next mileage rate in late December 2027. July 2026 shows mileage can also move mid-year.

**A conflict at GSA.** Its [mileage page][gsamil] dates the mid-2026 change "Jun. 1, 2026", while its own [bulletin list][bul] dates it 7/1/2026. The IRS says 1 July, and the IRS figure is the one that matters here.

## What an employer must reimburse

### Federal

Wages must be paid "free and clear". If a Worker must buy tools specifically needed for the employer's work, and the cost cuts into minimum wage or overtime due in any workweek, that breaks the Act ([29 CFR 531.35][531]). That makes it a test per workweek against pay, which Expenses can't do alone.

A genuine repayment is left out of the overtime base. A disproportionately large one is not: the excess goes in. Payments up to the federal travel figures or the IRS rates are reasonable by definition ([29 CFR 778.217][778]).

### By Region

| Region               | What must be met                                                                                                                                                 | Deadline to claim                                       | Deadline to pay                                                  | Anything else                                                                                                                                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| California           | "All necessary expenditures or losses" in direct consequence of the job ([Labor Code 2802][dlselaws])                                                            | None in the section                                     | None in the section; interest runs from the day the cost was met | Can't be waived by agreement ([DLSE manual 29.2.6][dlse])                                                                                                                                                             |
| Illinois             | Necessary costs within the scope of employment, directly related to services for the employer ([820 ILCS 115/9.5][il])                                           | 30 calendar days, unless a written policy allows longer | None found in the section                                        | Only costs the employer authorised or required. A written policy's limits hold, unless they allow nothing or next to nothing. Breaking the policy loses the right. A signed statement stands in for a missing receipt |
| Montana              | All the employee "necessarily expends or loses" ([MCA 39-2-701][mt])                                                                                             | None                                                    | None                                                             | Ordinary business risks excluded                                                                                                                                                                                      |
| North Dakota         | The same wording ([NDCC 34-02-01][nd])                                                                                                                           | None                                                    | None                                                             | Tools or equipment also used outside work are excluded                                                                                                                                                                |
| South Dakota         | The same wording ([SDCL 60-2-1][sd])                                                                                                                             | None                                                    | None                                                             |                                                                                                                                                                                                                       |
| New Hampshire        | Costs met for the job at the employer's request, not covered by wages or an advance ([RSA 275:57][nh])                                                           | None found                                              | 30 days from proof of payment                                    | Penalties for wilful breach                                                                                                                                                                                           |
| Iowa                 | Costs the employer authorised ([Iowa Code 91A.3(6)][ia])                                                                                                         | None                                                    | In advance, or 30 days from the claim                            | A refusal, whole or part, needs written reasons in the same 30 days                                                                                                                                                   |
| Massachusetts        | Transport costs of travel the employer requires during the working day ([454 CMR 27.04(4)][ma])                                                                  | None found                                              | None found                                                       | The commute is excluded                                                                                                                                                                                               |
| District of Columbia | Travel expenses and tools, on top of wages ([DOES poster][dcposter]; [D.C. Code 32-1006][dc])                                                                    | Unconfirmed                                             | Unconfirmed                                                      | The regulation itself (7 DCMR 909 and 910) couldn't be read                                                                                                                                                           |
| New York             | Nothing by itself: it is an offence not to pay agreed expenses ([Labor Law 198-c][ny])                                                                           | By the agreement                                        | 30 days after payment is due                                     | Doesn't apply to executive, administrative or professional staff earning over $1,300 a week                                                                                                                           |
| Minnesota            | Deductions for uniforms, equipment, supplies and work travel can't cut into the minimum wage, and are repaid when employment ends ([177.24, subds. 4 and 5][mn]) | None                                                    | When employment ends                                             | A rule on deductions, not a general duty                                                                                                                                                                              |

More on the two named in the question:

- **California and mileage.** The Labor Commissioner's manual says the IRS rate satisfies the duty "in the absence of evidence to the contrary" ([29.2.4][dlse]). It is a presumption, not a minimum: a [1998 opinion letter][dlse98] says a Worker can still prove their real cost was higher. Repayment folded into salary counts only if there is a way to tell how much of the pay it is ([29.2.3][dlse]). [SB 809][sb809] added section 2802.2 from 1 January 2026, on vehicles the employee owns; its text couldn't be read.
- **Illinois** weighs five factors to decide who a cost mainly benefits. No answer to a claim counts as a refusal. If practice goes beyond the written policy, the employer owes the higher amount in full. Unpaid Expenses join the final pay. Employers keep policies, claims, decisions and proof of payment for **3 years** ([56 Ill. Adm. Code 300.540][iladmin], effective 31 March 2023).

**Seattle** requires all necessary expenditures to be reimbursed. Limits, pre-approval and monthly allowances are allowed, but the Worker must still be able to claim the rest of a necessary cost, and a necessary one may be owed even without the pre-approval the employer demands ([Office of Labor Standards, section J][sea]). So a duty can sit below a Region, at a city.

This is not a survey of all fifty states. The Regions not listed were not checked one by one, and a search found no new reimbursement duty enacted in 2026.

## When a repayment is tax-free: the accountable plan

A payment stays out of wages if the arrangement meets three tests ([26 CFR 1.62-2][162]; [Publication 15 (2027)][p15], section 5):

1. **Business connection**: it pays only for costs of doing the employer's work that would be deductible.
2. **Substantiation**: the Worker shows each cost in a reasonable time.
3. **Return of excess**: the Worker gives back any advance beyond what they showed.

Each has consequences for a rules model:

- **The safe harbour dates** are an advance within 30 days of the cost, evidence within **60 days** after it, and any excess returned within **120 days** after it. Alternatively, a statement at least quarterly, answered within 120 days ([1.62-2(g)][162]). Later isn't automatically too late, since "reasonable" depends on the facts.
- **Some costs are taxable whatever the evidence.** Real costs that aren't deductible, "travel that is not away from home" being the regulation's own example, are treated as paid under a nonaccountable plan ([1.62-2(d)(2)][162]). "Away from home" means away for substantially longer than a day's work and needing sleep or rest ([Publication 463][p463]). So a **meal allowance on a day trip** is not covered by the travel rates. Whether another exclusion, such as occasional overtime meals, applies was not researched.
- **Commuting** between home and the regular workplace is personal. A work location realistically expected to last a year or less is temporary; past that, or once it is expected to go past that, travel there stops being tax-free ([Publication 463][p463]).
- **An amount paid whether or not costs arise** is wages in full ([1.62-2(d)(3)][162]), which rules out an unconditional monthly car allowance.
- **The repayment must be identifiable**: a separate payment, or a specified amount in a combined one ([31.3401(a)-4][3401]). A **Pay run** needs Expenses as their own line.
- **A Worker can't make up the difference on their own tax return.** The deduction for unreimbursed employee costs is permanently gone for most employees ([Notice 2027-2][n2702], section 3).

## Mileage

- The tax-free amount is **the lower of what was paid and the standard rate times the substantiated miles** ([Rev. Proc. 2019-46][rp46], 7.01).
- One rate covers all distances. There is no threshold and no running yearly total. It covers cars, vans, pickups and panel trucks ([3.01][rp46]); fuel type makes no difference. **Motorcycles and bicycles have no IRS rate** in the notices read: GSA's motorcycle rate binds federal agencies only, so treating it as tax-free for others is unconfirmed.
- **Parking and tolls are separate**, on top of the rate ([4.03][rp46]). Fuel, insurance, maintenance and depreciation are inside it.
- Evidence is the miles, the date, the place and the business purpose ([7.02][rp46]). No fuel receipt is needed.
- **Which rate applies turned on two dates in 2026.** The 76-cent rate needed the miles driven **and** the allowance paid on or after 1 July 2026; June miles paid in July stayed at 72.5 cents ([Announcement 2026-11][irb2629]). For employer allowances, Notice 2027-2 doesn't repeat that wording, so using the date driven across New Year is the natural reading, not a quoted rule.
- **Fixed and variable rate (FAVR) allowances** are an alternative: a fixed periodic payment plus a rate per mile, based on local costs. They bring at least 5,000 miles a year, at least five covered employees, a standard car cost of at most $62,200, and more ([Rev. Proc. 2019-46][rp46], section 6; [Notice 2027-2][n2702]). Worth naming as unsupported in v1.

## Travel, meals and lodging

There are three ways to pay:

1. **Actual cost**, with evidence. No federal ceiling for tax.
2. **Per diem at the federal rate** for the place where the Worker sleeps: lodging, meals and incidentals together, or meals and incidentals alone when lodging is paid at cost or provided. The tax-free amount each day is the lower of the allowance and the federal rate ([Rev. Proc. 2019-48][rp48], 4.01 and 4.02).
3. **High-low**: two rates for the contiguous US, with a yearly list of high-cost localities, many for only part of the year ([Notice 2026-60][n2660]).

The rules on top:

- **Who sets the rates**: GSA for the 48 contiguous states and DC; the Defense Department for Alaska, Hawaii, Puerto Rico and the possessions; the State Department for foreign places ([Rev. Proc. 2019-48][rp48], 3.02). So "domestic" and "foreign" aren't the whole split: Alaska has its own rates, such as Anchorage at $239 or $329 lodging by season and $148 meals in 2026 ([Civilian Bulletin 333][dod]).
- **Consistency**: a payor using high-low for a Worker must use it for all that Worker's travel in the contiguous US in the calendar year, and can't switch in the last three months. Foreign trips may use another method ([5.03, 5.04][rp48]).
- **October to December**: a payor may stay on the rates of the first nine months to the year's end, if it does so consistently ([4.06, 5.04][rp48]). So two sets of rates are lawful at once.
- **Part days**: three quarters of the meals rate for the first and last day, or any other consistent, reasonable method ([6.04][rp48]). Federal staff get 75% on those days, and need more than 12 hours of travel to get anything ([41 CFR 301-11.1, 301-11.20][301-11]).
- **Meals provided**: the IRS does **not** require a reduction if the Worker is reasonably expected to have some meal costs ([6.03][rp48]). Federal staff must deduct each meal by GSA's table ($16 breakfast, $19 lunch and $28 dinner at the $68 tier), take the whole meal off even on a 75% day, and never go below the $5 incidentals. Airline meals and free hotel meals don't count ([41 CFR 301-11.21][301-11]; [GSA M&IE][mie]). An **Account** may copy this; tax law doesn't make it.
- **No paying twice**: a meal repaid at cost on a day that already has a meals allowance is wages ([6.06][rp48]). That is a check across Expenses, not within one.
- **Shareholders**: lodging-inclusive per diems and high-low aren't available to a Worker who owns more than 10% of a company payor, one of the related-party cases ([6.07][rp48]).
- **Federal travel rules were rewritten** in December 2025 (90 FR 56893), so older section numbers, including those in Rev. Proc. 2019-48 and GSA's highlights, no longer match.

## Evidence

- **Receipts** are needed for lodging while travelling at any amount, and for any other cost of **$75 or more**. For transport, only if a receipt is readily available ([26 CFR 1.274-5(c)(2)(iii)][2745]). Below that, the cost must still be recorded. Federal staff have a slightly different line: over $75 ([41 CFR 301-52.1][301-52]).
- **A per diem that includes lodging needs no lodging receipt** ([Rev. Proc. 2019-48][rp48], 6.02). Time, place and business purpose are still needed.
- **What a receipt must show**: amount, date, place and the nature of the cost. A hotel's shows its name and location, the date, and separate amounts for lodging, meals and telephone. A restaurant's shows its name and location, the date, the amount and the **number of people served** ([1.274-5(c)(2)(iii)(B)][2745]).
- **Business purpose** is always needed. Vague categories such as "miscellaneous business expenses" aren't enough ([1.62-2(e)(3)][162]).
- **Sales tax needs no field of its own** for federal tax: the rules on receipts don't ask for it, and the US has no VAT to reclaim. Lodging tax is paid separately from the nightly rate under the federal staff rules inside the US, and not abroad ([41 CFR 301-11.16][301-11]).
- **Digital copies are fine** if the system keeps them legible and readable, indexed, reproducible on demand, and traceable to the books ([Rev. Proc. 97-22][rp97], section 4). That it is still in force was not separately confirmed.

## Keeping records

| Who                | What                                                | How long                                                          | Source                               |
| ------------------ | --------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------ |
| Employer, federal  | Employment tax records                              | At least 4 years after the tax is due or paid, whichever is later | [26 CFR 31.6001-1(e)][6001]          |
| Employer, federal  | Payroll records                                     | 3 years                                                           | [29 CFR 516.5][5165]                 |
| Employer, federal  | Supplementary basic records                         | 2 years                                                           | [29 CFR 516.6][5166]                 |
| Employer, Illinois | Policies, claims, decisions, payments and documents | 3 years                                                           | [56 Ill. Adm. Code 300.540][iladmin] |

Four years is the longest of these that is a plain number. It runs from the tax date, not the cost or the claim. Income tax records have an open-ended test, for as long as they may matter to tax, so an **Account** may want longer. Other Regions' periods weren't checked.

## What is taxable, and how payroll reports it

| Case                                                                  | Taxable part              | When                                                       |
| --------------------------------------------------------------------- | ------------------------- | ---------------------------------------------------------- |
| Actual cost, evidenced in time                                        | None                      |                                                            |
| Mileage or per diem at or below the federal rate, evidenced           | None, and not on Form W-2 |                                                            |
| Mileage or per diem above the federal rate, evidenced                 | The excess                | The pay period it is paid in                               |
| No evidence in a reasonable time, or an advance's excess not returned | The part not evidenced    | By the first payroll period after the reasonable time ends |
| The arrangement fails the three tests                                 | **All of it**             | When paid                                                  |

Sources: [26 CFR 1.62-2(h)][162], [31.3401(a)-4][3401].

Taxable amounts are wages for income tax withholding, Social Security, Medicare and unemployment tax, withheld as supplemental wages; the optional flat rate is 22% in 2027, and 37% above $1 million ([Publication 15 (2027)][p15]).

**The tax-free part also has to be handed over in one case.** When an allowance goes above the federal rate, the excess is wages, and the tax-free part is reported in **Form W-2, box 12, code L** ([W-2 instructions, 2026][w2]). Payroll therefore needs both parts, and which method was used. Without an excess, nothing is reported.

Whether each Region's income tax follows these federal figures was not checked.

## Where the rates are published

| Rate                                    | Changes                                            | For a machine                                                                                                                |
| --------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| IRS mileage                             | Yearly in late December, and by exception mid-year | No: a PDF notice and web pages                                                                                               |
| IRS high-low and its localities         | Yearly in September, for 1 October                 | No: a PDF table                                                                                                              |
| GSA lodging and meals                   | Yearly, for 1 October                              | Yes: a [JSON API][api] with a free key (1,000 calls an hour), by city, state or ZIP code and year, and [spreadsheets][files] |
| GSA mileage                             | With the IRS rate                                  | No: a web page                                                                                                               |
| Defense, Alaska, Hawaii and territories | As reviewed                                        | Tables in the [Federal Register][dod]                                                                                        |
| State Department, foreign               | Monthly                                            | Excel files by effective date ([allowances.state.gov][state]), unconfirmed below                                             |

GSA's API offers up to three years. Older rates have to be kept by us.

## What this demands of a rules model

1. **Rules by Region below the Country**, as Time's **Region Policy** and **Region template** do. The US's duties are nearly all there. City rules (Seattle) need at least a note.
2. **A minimum that isn't a number.** "All necessary costs" can't be held as a rate. The model needs a flag on a Region, "necessary costs must be met in full", that warns when an Account's limit, deadline or refusal would leave part of a cost unpaid. Whether an Account's limit is final differs by Region: in Illinois a written one is, if it isn't token; in California the Worker can still claim the rest.
3. **Two separate outcomes for each Expense**: what is payable, and what is tax-free. The second has a reason as well as an amount.
4. **A tax-free test made of conditions**, not only a ceiling: evidence complete, in time, business purpose given, away overnight, temporary location. Failing one can make the whole Expense taxable.
5. **Three kinds of basis**: actual cost; quantity times a rate (miles); and days times a rate that depends on place, month and day type. The tax-free ceiling applies to the last two only.
6. **Rates with a start date, several per year, never overwritten**, chosen by the date of the cost and, in some cases, also by the date paid. Calendar-year (mileage) and October (travel) cycles run side by side.
7. **Rates by place**: country, state, county or city, and season, in US dollars, from three bodies. Entering them by hand isn't practical for GSA's 295 areas; high-low gives a short alternative.
8. **Day types and proration**: full day, first and last day at 75%, a minimum length of trip, and optional deductions for each meal provided, with a floor.
9. **Evidence rules by type and amount**: always (lodging), from $75 inclusive (the rest), never (mileage, lodging-inclusive per diem), and a signed statement in place of a lost receipt.
10. **Several clocks, each with its own start**: 60 days from the cost for tax, 30 days from the cost in Illinois, 30 days from the claim or proof to pay in Iowa and New Hampshire. A missed claim deadline may make an Expense taxable, or lose the right, or do neither. Those are different effects, not one "too late".
11. **Checks across Expenses**: no actual meal on a day with a meals allowance; one travel method per Worker per calendar year; time at one work location against a year.
12. **No running total for mileage.** The US needs none; the model should allow a threshold without requiring one.
13. **Reasons on a refusal, and an answer in time**: Iowa wants written reasons, Illinois treats silence as refusal.
14. **Handover to the Pay run** of the tax-free amount, the taxable amount, the basis used and the dates, as a line separate from pay.
15. **Retention** counted from a tax date, at least 4 years.

### Against what the map has settled

- **"For tax, we only mark the part above the Country's tax-free amount" is too narrow for the US.** An Expense can be wholly taxable for lack of evidence, for lateness or for its type, with no amount exceeded. The mark has to carry a whole-Expense case and its reason.
- **"Except where law sets a minimum the Account can't go below" holds**, but the minimum sits in a Region, and is a duty to meet necessary cost rather than a figure.
- **Advances are out of scope**, which removes the 30- and 120-day rules. The 60-day rule stays.
- **Every Worker is covered**, but the rules here are for employees. An **EOR worker** fits: a payor may be the employer, its agent or a third party ([1.62-2(b)][162]). How a self-employed Worker's Expenses are treated was not researched.
- **Recording VAT isn't needed** for the US.

## Not confirmed

- **Pages that couldn't be opened.** The sites for Illinois statutes, New Hampshire, Massachusetts, California's leginfo and the State Department refused or timed out. Illinois 9.5, New Hampshire 275:57 and Massachusetts 27.04(4) rest on extracts a search returned from those official pages. Labor Code 2802 was read in the Labor Commissioner's 2013 booklet and manual, not the current code. New York 198-c was read in summary from the Senate's page.
- **Illinois 300.540** was read at Cornell's Legal Information Institute, a copy, not the state's own site.
- **California 2802.2** (SB 809): only that it exists and when it took effect, from search extracts.
- **DC 7 DCMR 909 and 910**: not read. The labour department's poster and the enabling statute only.
- **State Department rates**: the January 2027 table wasn't seen. That rates are monthly is in [Rev. Proc. 2019-48][rp48]; the file formats are from a search extract.
- **GSA's meals table** isn't labelled with its year; its tiers match the 2027 notice.
- **W-2 instructions** are the 2026 edition; no 2027 edition was looked at. **Publication 463** is the edition for 2025 returns.
- **Not researched**: states not listed, other cities, state income tax, self-employed Workers, home-office and phone stipends, and relocation.

[531]: https://www.ecfr.gov/current/title-29/section-531.35
[778]: https://www.ecfr.gov/current/title-29/section-778.217
[5165]: https://www.ecfr.gov/current/title-29/section-516.5
[5166]: https://www.ecfr.gov/current/title-29/section-516.6
[162]: https://www.ecfr.gov/current/title-26/section-1.62-2
[2745]: https://www.ecfr.gov/current/title-26/section-1.274-5
[3401]: https://www.ecfr.gov/current/title-26/section-31.3401(a)-4
[6001]: https://www.ecfr.gov/current/title-26/section-31.6001-1
[301-11]: https://www.ecfr.gov/current/title-41/part-301-11
[301-52]: https://www.ecfr.gov/current/title-41/part-301-52
[n2702]: https://www.irs.gov/pub/irs-drop/n-27-02.pdf
[n2610]: https://www.irs.gov/pub/irs-drop/n-26-10.pdf
[irb2629]: https://www.irs.gov/irb/2026-29_irb
[n2660]: https://www.irs.gov/pub/irs-drop/n-26-60.pdf
[rp46]: https://www.irs.gov/pub/irs-drop/rp-19-46.pdf
[rp48]: https://www.irs.gov/pub/irs-drop/rp-19-48.pdf
[rp97]: https://www.irs.gov/pub/irs-irbs/irb97-13.pdf
[p15]: https://www.irs.gov/pub/irs-pdf/p15.pdf
[p463]: https://www.irs.gov/pub/irs-pdf/p463.pdf
[w2]: https://www.irs.gov/pub/irs-pdf/iw2w3.pdf
[fr27]: https://www.federalregister.gov/documents/2026/09/10/2026-18439/maximum-per-diem-reimbursement-rates-for-the-continental-united-states-conus
[gsamil]: https://www.gsa.gov/travel/mileage-reimbursements
[bul]: https://www.gsa.gov/policy-regulations/regulations/federal-travel-regulation/ftr-and-related-files
[mie]: https://www.gsa.gov/mie
[api]: https://open.gsa.gov/api/perdiem/
[files]: https://www.gsa.gov/travel/plan-a-trip/per-diem-rates/per-diem-files
[dod]: https://www.federalregister.gov/d/2026-23712
[state]: https://allowances.state.gov/ExcelVersion.asp
[dlselaws]: https://www.dir.ca.gov/dlse/lawstimemannerpaymentwages.pdf
[dlse]: https://www.dir.ca.gov/dlse/DLSEManual/dlse_enfcmanual.pdf
[dlse98]: https://dir.ca.gov/dlse/opinions/1998-11-05.pdf
[sb809]: https://leginfo.legislature.ca.gov/faces/billNavClient.xhtml?bill_id=202520260SB809
[il]: https://www.ilga.gov/documents/legislation/ilcs/documents/082001150k9.5.htm
[iladmin]: https://www.law.cornell.edu/regulations/illinois/Ill-Admin-Code-tit-56-SS-300.540
[mt]: https://archive.legmt.gov/bills/mca/title_0390/chapter_0020/part_0070/section_0010/0390-0020-0070-0010.html
[nd]: https://ndlegis.gov/cencode/t34c02.pdf
[sd]: https://sdlegislature.gov/Statutes/60-2-1
[nh]: https://gc.nh.gov/rsa/html/XXIII/275/275-57.htm
[ia]: https://www.legis.iowa.gov/docs/code/91A.3.pdf
[ma]: https://www.mass.gov/doc/454-cmr-27-minimum-wage/download
[dcposter]: https://does.dc.gov/sites/default/files/dc/sites/does/publication/attachments/2024%20Minimum%20Wage%20Poster.pdf
[dc]: https://code.dccouncil.gov/us/dc/council/code/sections/32-1006
[ny]: https://www.nysenate.gov/legislation/laws/LAB/198-C
[mn]: https://www.revisor.mn.gov/statutes/cite/177.24
[sea]: https://www.seattle.gov/documents/Departments/LaborStandards/25_0930_WTO_QA_ADA.pdf
