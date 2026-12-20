# How established leave products model accrual

Research for [#1030](https://github.com/recipher/poc/issues/1030), part of the map [Accrual in Time](https://github.com/recipher/poc/issues/1029). It records how other products work. It makes no recommendation.

**Question.** How do established leave and HR products model accrual? It covers frequency and amounts, rounding, waiting and probation periods, taking leave before it's earned, anniversary Leave years against a fixed one, a Worker switched to accrual partway through a year, and Carry-over and leaving out of an accrual year. Which patterns recur, and where do the products differ?

**Date.** 2026-12-20.

**Vocabulary.** The terms follow [Time's glossary](../glossary/time.md). An **Allowance** is the Policy's figure for a full Leave year. An **Entitlement** is one Worker's figure for one Leave year. A **Balance** is what's left of it. Products call these things "policy", "plan", "allowance", "accrual" and "cycle", and this file keeps their words only where it quotes them. "Accrual" here means an Entitlement that is earned through the Leave year, not held from its start.

## Method and source limits

Only the products' own public help centres and docs were used. The products are Workday, BambooHR, Gusto, Factorial, Personio and HiBob.

- **Read on the page:** Workday's Administrator Guide and course manuals (doc.workday.com), Gusto's help centre, Factorial's help centre and BambooHR's product-update notes.
- **Search text only:** BambooHR's help centre needs a login to read, and the help centres of Personio and HiBob refused automated fetches (HTTP 403). For these three, the facts come from the vendor's own page text as the search engine returned it. They are cited to that page and marked **(search text)**.
- **Personio community:** some Personio points come only from its community forum. Answers there are by customers and consultants as well as staff. They are marked **(community, lower confidence)**.
- **Unverified:** anything not found in any of these is marked **unverified**.

Lattice, Humi and Jibble appeared in searches and are mentioned once, for the waiting-period variants. Their help-centre text was read only through search.

## Summary

### Patterns that recur

1. **An accrual is a schedule attached to the Allowance, not a different Allowance.** Every product states an annual figure and spreads it: Gusto's "Fixed amount accrual is always based on an annual total", BambooHR's "total amount … per year is divided by 12" and Workday's per-period amount. Upfront granting is one setting of the same schedule (Factorial's "All at Once", Gusto's "Yearly", HiBob's start-of-cycle grant, Workday's "Front-Loaded").
2. **Monthly is the common frequency, and products also offer per pay period, daily or per hour worked.** Each product posts on a date within the period, and almost all let the admin choose the **start or end of the period** (BambooHR, HiBob, Personio, Workday, and Factorial's 1st, 15th or last day).
3. **Fractions are kept, and rounding is narrow or for display only.** HiBob says rounding "is used for display purposes only and will not change the actual calculated balance". Personio's rounding rule "doesn't apply to monthly entitlements". Workday applies a rounding definition only to front-loaded or as-of-date calculations, not to each period's accrual.
4. **A waiting period is a separate setting from the accrual rate.** It comes in three variants: no accrual until it ends (Workday, BambooHR, Jibble); accrual from day one but no use until it ends (Humi, and Gusto's separate "Usage threshold"); or accrual held back and credited when it ends (Lattice).
5. **Whether leave may be taken before it's earned is a Balance floor.** Products express it as a negative-balance limit: none, a cap in hours or days, or no limit. Workday's "lower limit" and Gusto's "No limit, 8, 16, 40, or custom" are examples. Workday can make the check a warning rather than a refusal.
6. **The year is fixed by default, and the Worker's anniversary is an option.** Every product that documents it offers both: Gusto's "On each employee's start date" or "On the same date for everyone", Personio's "Employee's work anniversary" as the accrual year start, Workday's anniversary balance period, and BambooHR's hire-date or specific-date accrual start.
7. **Carry-over works the same under accrual as under an upfront grant.** It has a cap, which may be zero or unlimited, and an expiry in months. None of the products documents a Carry-over rule special to accrual.
8. **Changing a Worker's schedule mid-year is an effective-dated reassignment that recalculates from that date.** Workday prorates to the as-of date. BambooHR "overwrites all accruals from that date forward". Personio assigns a new policy from the start of the current period or of the next one.

### Where the products differ

- **Accrued for this year, or for the next.** Only Factorial offers both as a setting. Under "Same Cycle" the Worker uses leave in the year it accrues, and under "Next Cycle" leave "is only available in the following cycle", with "France: days are accrued this cycle for next cycle". The others assume the same year.
- **What counts as available.** Factorial can check a request against what will have accrued "by the end date of the leave". Workday's projected balance counts accruals up to a chosen date. Gusto and BambooHR count what has accrued to date and let a negative floor cover the rest.
- **Who refuses.** Factorial with negatives off still lets the Worker ask: "the responsible to approve will decide". Workday refuses at saving, or warns. Gusto lets admins and managers record past the floor.
- **Changing the schedule mid-year.** Workday computes the adjustment automatically, prorating front-loaded balances "based on the effective date of the job change". BambooHR recalculates forward but leaves earlier over-accruals to a manual adjustment. Personio can't edit an assigned policy and has the admin unassign it or assign a new one.
- **Leaving.** Workday makes a separate termination adjustment on the termination date. HiBob can "prorate the amount accrued on termination". Gusto pays out the current pay period's accrual in full ("Hours will not be prorated"). Personio prorates at the end by month or by day.
- **Caps on what's held.** Gusto, BambooHR and Workday stop accruing at a maximum Balance and resume below it. Personio has had no such cap ("there's no option to limit the balance at i.e. 24 days", community).
- **Anniversary years and Carry-over.** Gusto doesn't support Carry-over for an anniversary all-at-once policy. Workday warns that its Carry-over reports are unreliable when the date "varies by worker". HiBob's Carry-over expiry works "only when the time off cycle is set to Annual".

## 1. Frequency and amounts

| Product   | Frequencies offered                                                                                                                                                              | When it posts                                                                                                                                                                                              | Amount                                                                                                                                                                         |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Workday   | Per period of a period schedule (the default), front-loaded, or a custom frequency: "a first accrual date and then at a recurring interval in days or months" [W1][W2]           | Start of period, end of period, or custom [W2]. Start of period "typically results in workers reaching accrual limits sooner" [W3]                                                                         | A constant or a calculation, such as a lookup by years of service [W1]                                                                                                         |
| BambooHR  | Daily, weekly, bi-weekly, monthly, quarterly or yearly, or per hour worked [B1] (search text)                                                                                    | Start of the period ("the first day of the period") or end ("the day after the period closes") [B1] (search text)                                                                                          | "Total amount of time off per year is divided by 12 months and accrued monthly" for monthly [B1] (search text); levels by service change on the anniversary [B2] (search text) |
| Gusto     | Hours worked (with each payroll), fixed amount per pay period, or yearly fixed amount [G1]                                                                                       | With each payroll; a yearly amount "only adds a balance on the policy's reset date" [G1]                                                                                                                   | Entered as a yearly "Base rate", which per-pay-period accrual splits across paychecks [G1]                                                                                     |
| Factorial | All at once, daily, monthly, or twice a month [F1]                                                                                                                               | Monthly on "the 1st", "the 15th" or "the last day of the month"; twice a month on the 1st and 15th, or the 15th and last day [F1]                                                                          | The allowance spread across the cycle; "All at Once: Full leave is granted at the start of the cycle" [F1]                                                                     |
| Personio  | Yearly or monthly granting [P1][P2] (search text). Community answers describe the granting method as "up front or after a fully worked month" [P3] (community, lower confidence) | Monthly granting can be "at the start of the month or at the end" [P4] (community, lower confidence)                                                                                                       | Personio's UK guide gives regular-hours workers 1/12 of the year each month [P5]                                                                                               |
| HiBob     | Annual and monthly cycles at least [H1] (search text). The full list is **unverified**                                                                                           | "Whether the accrual will be given at the beginning of the cycle or only after the cycle ends" [H1] (search text). On monthly cycles it is "always given at the beginning of the month" [H2] (search text) | The allowance, optionally scaled by FTE: "80% … will be entitled to 20*0.8 = 16 days" [H1] (search text)                                                                       |

Every product works from an annual figure. Only Workday documents a per-period amount that is itself a calculation, rather than the annual figure divided. Denmark's 2.08 days a month (25 ÷ 12) and the generic Allowance ÷ 12 both fit every product's monthly schedule. Japan's single grant six months after the Start date fits Workday's custom first accrual date and, as a one-off grant, Gusto's anniversary yearly amount. The others need a workaround: Personio's Finland best practice imports the entitlement by hand on the right day [P6] (community, lower confidence).

## 2. Rounding

- **HiBob:** rounding is set under Balance rounding and "is used for display purposes only and will not change the actual calculated balance" [H1] (search text).
- **Personio:** rounding "applies to yearly granting cycles, when the annual entitlement is not a whole number. The rounding rule doesn't apply to monthly entitlements" [P1] (search text). Community answers list the choices as none, up at .5, to the nearest half day, or to the nearest whole day [P7] (community, lower confidence). Changing rounding on a policy "recalculates existing balances" [P8] (search text).
- **Workday:** "Select a rounding definition to apply to front-loaded or as-of-date accrual calculations" [W2]. So it rounds a prorated grant, not each period's posting. The course manual's proration examples keep fractions such as 0.375 [W1], and the search text cites an example rounding to the nearest 0.1 **(unverified on the page)**.
- **Factorial:** rounding is a choice of display. It shows days and half days (23.5), decimals (23.6), or "Rounded Up: Leave is always displayed as whole numbers" [F1].
- **BambooHR and Gusto:** neither page found documents rounding or decimal precision [G1]. For BambooHR this is **unverified**.

**Pattern.** Each period's accrual is kept as a fraction. Rounding, where it exists, applies either to what is shown or to a one-off prorated grant (a joiner's first year, an upfront Allowance), never to each month's posting. No product documents rounding at the year end or at Carry-over.

## 3. Waiting and probation periods

| Product   | What a waiting period does                                                                                                                                                                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workday   | There is no dedicated setting. It is built from the accrual's scheduling or eligibility, for example "Employees begin accruing vacation time off three months after their hire date". Separate eligibility rules can delay requests, such as until a year after hire [W1] |
| BambooHR  | Delays accrual: "Employees start accruing time 2 weeks after their hire date" [B1] (search text)                                                                                                                                                                          |
| Gusto     | Two separate thresholds: an "Accrual threshold" blocks earning and a "Usage threshold" blocks requesting. The options are none, 30, 60 or 90 days, or custom, in calendar days. "If a waiting period ends mid-period, accrual begins on the next full pay period" [G1]    |
| Lattice   | A waiting period before accrual, with an option to accrue during it and credit "that balance once the waiting period has been satisfied" (search text)                                                                                                                    |
| Humi      | Accrual continues and booking is blocked: it prevents "booking time off that would occur within a certain amount of time after their start date" (search text)                                                                                                            |
| Personio  | No waiting-period setting was found. Probation is handled by assigning a different policy, or an anniversary accrual year start, once probation ends [P9] (community, lower confidence). **Unverified** on the help centre                                                |
| HiBob     | **Unverified.** No HiBob page on waiting periods was found                                                                                                                                                                                                                |
| Factorial | **Unverified** on the page read                                                                                                                                                                                                                                           |

**Pattern.** A waiting period has three possible effects, and products choose between them or offer more than one:

1. Nothing accrues during it, and accrual starts at its end.
2. Accrual runs from the Start date, but nothing can be taken until the period ends.
3. Accrual runs but is held back, then credited in one go when the period ends.

Gusto keeps "may earn" and "may request" as two settings. The distinction matters for Japan, where nothing is granted before six months but the grant then covers the whole first period (see [Japan](annual-leave-rules-hard-countries.md#japan)). That is variant 3, or a single grant, not variant 1.

## 4. Taking leave before it's earned

| Product   | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workday   | A plan's lower limit, such as -1 × the annual accrual [W1], sets how far a Balance may go below zero. Beyond it, time off becomes unpaid. "Maximum Unpaid Time Off Units Allowed" set to zero blocks it. A validation can refuse the request or, with its check box cleared, save it "while generating a warning message" [W4]. A projected balance shows "Available time − Requested time = Remaining time" as of a chosen date [W5] (search text) |
| Gusto     | Negative balances "let team members take time off before they've earned it". The floor is No limit, 8, 16, 40 or custom hours, and a negative "accrue[s] back toward zero on future payrolls". "Admins and managers can record time off that exceeds the limit" [G1]                                                                                                                                                                                |
| Factorial | With negatives allowed, a request is "restricted to the total amount of available days by the end date of the leave", using a forecast of "how many days will remain available at the leave end date". With them disallowed, "the employee will be able to request any amount of days, and the responsible to approve will decide" [F1]. The page also says such requests are blocked, which contradicts this                                       |
| BambooHR  | Balances can go negative [B3] (search text). The setting that controls it is **unverified**. A "reset negative balance" option returns a negative to zero on the Carry-over date [B1] (search text)                                                                                                                                                                                                                                                 |
| Personio  | A Balance can be negative, for example before a policy's start when it is assigned in advance [P10] (search text). A setting to control negatives was "planned" in a community answer [P11] (community, lower confidence). **Unverified**                                                                                                                                                                                                           |
| HiBob     | **Unverified**                                                                                                                                                                                                                                                                                                                                                                                                                                      |

**Pattern.** The products give three answers, all expressed as a floor on the Balance:

- **Refused:** a floor of zero.
- **Capped:** a floor below zero, in hours or days.
- **Allowed:** no floor.

Two products also offer **warned**: Workday's warning validation, and Factorial leaving it to the Approver. Either a floor or a warning has to say what "earned" means at the request. Factorial and Workday both measure what will have accrued by the leave's date, not what has accrued today. Today, a Balance in Time "may fall below nothing, and nothing is refused for want of it" ([glossary](../glossary/time.md)), which is the "allowed" answer.

## 5. Anniversary Leave years against a fixed one

- **Gusto:** limited policies reset "On each employee's start date" or "On the same date for everyone (for example, January 1)". "Carryover is not supported for anniversary all-at-once policies." With a shared reset date, a yearly amount for someone added mid-year gives "no balance until the next reset", which has to be added by hand [G1].
- **Workday:** a plan's balance period may follow each Worker's anniversary. "Always select the Balance Period Start Date option for anniversary plans" [W1]. Carry-over reports aren't reliable "for time off plans that have a carryover date that varies by worker" [W6] (search text). Separately, a custom-frequency accrual can post "every month on the anniversary of the first accrual date" [W2].
- **Personio:** the accrual year start is a policy setting: 1 January, or "Employee's work anniversary". The setting comes with the absence type, so a support answer suggested a new absence type to get the anniversary option [P9] (search text and community).
- **BambooHR:** the accrual start date is the hire date or a specific date such as "the first day of the year" [B4]. The Carry-over date is set separately, "typically December 31st" [B5] (search text). A move between service levels happens on the anniversary, with a prorated accrual for the part-period [B2] (search text).
- **HiBob:** cycle start dates are set per policy ("Year starts on or Cycle start date(s)") [H1] (search text). Carry-over expiry works only on annual cycles [H3] (search text). An anniversary option is **unverified**.
- **Factorial:** the cycle is a start date and a length, such as 12 months from January. An anniversary option is **unverified** on the page [F1].

**Pattern.** Four of six products document an anniversary year beside a fixed one, chosen per policy. Where it exists it complicates Carry-over: Gusto drops Carry-over for one case, Workday flags its reports, and HiBob limits Carry-over expiry to annual cycles. Factorial's "Next Cycle" is the only documented way to earn in one year and take in the next. It runs on the policy's own cycle, not the Worker's.

## 6. A Worker switched to accrual partway through a year

- **Workday:** a job change runs the Automated Accrual Adjustment service step, which "automatically prorates any front-loaded balances that the worker has, based on the effective date of the job change". For an as-of-date accrual, "Workday calculates the proration based on the as of date" [W7] (search text). Plan and accrual setups are effective-dated snapshots, and Workday advises against back-dating them [W8].
- **BambooHR:** the admin uses Change Policy on the employee and picks an effective date. "Selecting a past date overwrites all accruals from that date forward based on the current policy settings," but "Changing the start date does not remove past extra accruals, so you must subtract that amount by manually adjusting the balances" [B6] (search text). The API requires an accruing policy's effective date not to precede the hire date [B7] (search text).
- **Personio:** an assigned policy can't be edited. The admin unassigns it, or assigns a new one from the "Start of current entitlement period" or from the "Next entitlement periods" [P2][P12] (search text and community). Changing rounding, proration or Carry-over on a policy recalculates existing balances [P8] (search text).
- **Gusto:** employees are added to or removed from a policy [G2]. What a mid-year move does to the Balance is **unverified**.
- **HiBob and Factorial:** **unverified**. Factorial says changing the days on an existing allowance needs support "so earlier years are not affected" [F1].

**Pattern.** No product documents converting what an upfront Entitlement has already given into accrual. Each one either prorates the old grant to the change date and accrues from there (Workday), recalculates forward and leaves the difference to a manual adjustment (BambooHR), or makes the switch at a period boundary (Personio). Starting the new policy at the next Leave year is the clean path everywhere.

## 7. Carry-over and leaving out of an accrual year

**Carry-over.**

- **Workday:** a Carry-over limit caps it or, at zero, prevents it. For full Carry-over Workday suggests "999999999 Days" [W6] (search text). It runs before accruals on the same day [W3]. Each accrual can carry its own expiry from the date it was granted, and "the balance that expires soonest is used first" [W8].
- **BambooHR:** a limit is set, "any amount … above the specified carryover amount will be removed on the carryover date", and an expiry, which "cannot exceed 1 year" [B5][B8].
- **Gusto:** a Carry-over limit, with 0 for none. A negative carries if Carry-over is 0 [G1].
- **HiBob:** unlimited by default, with an optional cap. In HiBob's example, of 8 days left with a 5-day cap, "5 of these days will be carried over and the other 3 days will be discarded (lost)". Expiry is in months, annual cycles only [H3] (search text). "Bob does not support rolling carryover" [H4] (search text).
- **Factorial:** unlimited or capped, with an expiry "e.g., within three months of the new cycle" [F1].
- **Personio:** a use-by limit in months [P1] (search text).

Every product fixes Carry-over from the Balance at the year end, which is accrued less taken, whatever the frequency. Workday alone lets each period's accrual expire on its own date, which amounts to a rolling expiry [W8].

**Leaving.**

- **Workday:** termination adjustments "take effect on the termination date", and Adjust Time Off Balances can cancel what remains [W9] (search text). The course manual's delivered proration returns "a prorata percent based on calendar days" for a hire or termination mid-period. A hire and termination in the same period "will need to do a manual calculation" [W1].
- **Gusto:** for per-pay-period accrual, the current pay period's hours "are included in full. Hours will not be prorated." Payout is by default, and "a negative balance never reduces the final payout" [G1].
- **HiBob:** admins choose whether to "prorate the amount accrued on termination" [H1] (search text).
- **Personio:** proration at the end of a contract by month or by day was asked about in the community [P13] (community, lower confidence). Its German template grants the full year to someone who joins in the first half and works six full months [P10] (search text).

**Pattern.** At a Leaving date, products either keep the last period's accrual whole (Gusto), prorate it by calendar days (Workday), or offer the choice (HiBob). Products whose figure is in hours or pay periods keep the last period whole. Those whose figure is days in a year prorate it. A negative Balance at leaving is the employer's problem in every product, which is a payroll matter outside Time.

## Sources

**Workday** (doc.workday.com)

- [W1] [Calculations for time off plans](https://doc.workday.com/workday-education/en-us/course-manuals/absence-for-administrators/calculations-for-time-off-plans.html) (course manual)
- [W2] [Create Accruals](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/set-up-accruals-period-schedules-and-balances/dan1370796793888.html)
- [W3] [Concept: Accrual and Time Off Limits](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/set-up-accruals-period-schedules-and-balances/dan1370796789969.html)
- [W4] [Time off validations](https://doc.workday.com/workday-education/en-us/course-manuals/absence-for-administrators/time-off-validations.html) (course manual); [Create Time Off Plan Overrides for Time Offs](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/accrual-adjustments-and-overrides/hel1446837789590.html)
- [W5] [Time off plan balances](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/time-off-plan-balances/dan1370797344039.html) (search text)
- [W6] [Create Time Off Plan](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/set-up-time-off/dan1370797346658.html) and [time off plan balances](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/time-off-plan-balances/tef1502717438935.html) (search text)
- [W7] [Bulk prorate accruals](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/accrual-adjustments-and-overrides/bulk-prorate-accruals.html) (search text)
- [W8] [Concept: Accrual Expiration](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/set-up-accruals-period-schedules-and-balances/concept--accrual-expiration.html)
- [W9] [Time off plan balances: prorating and termination](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/time-off-plan-balances/suk1470071014844.html) (search text)

**BambooHR**

- [B1] [Create a Time Off Policy](https://bamboohr.screenstepslive.com/m/53906/l/587603-create-a-time-off-policy) and [Time Off Policy Accrual Schedule Options](https://bamboohr.screenstepslive.com/m/53906/l/587396-time-off-policy-accrual-schedule-options) (search text; needs a login)
- [B2] [Time Off FAQ](https://bamboohr.screenstepslive.com/m/53906/l/1478228-time-off-faq) (search text)
- [B3] [My employee's time off balance looks incorrect](https://help.bamboohr.com/s/article/1656956) (search text)
- [B4] [More Flexibility for Employee Time Off Accrual Policy Start Dates](https://www.bamboohr.com/product-updates/more-flexibility-for-employee-time-off-accrual-policy-start-dates)
- [B5] [Time Off Policy Options](https://bamboohr.screenstepslive.com/m/53906/l/645671-time-off-policy-options) and [Time Off Balance Reset After Carryover Date](https://www.bamboohr.com/product-updates/time-off-balance-reset-after-carryover-date) (search text)
- [B6] [Assign a Time Off Policy](https://bamboohr.screenstepslive.com/m/53906/l/587386-assign-a-time-off-policy) and [Update Accruals for an Employee's Time Off Policy](https://bamboohr.screenstepslive.com/m/53906/l/1162172-update-accruals-for-an-employee-s-time-off-policy) (search text)
- [B7] [Assign Employee Time Off Policy (API)](https://documentation.bamboohr.com/reference/assign-employee-time-off-policy) (search text)
- [B8] [Set Expiration Dates for Carryover Time Off Balances](https://www.bamboohr.com/product-updates/set-expiration-dates-for-carryover-time-off-balances)

**Gusto**

- [G1] [Set up a limited paid time off policy](https://support.gusto.com/team-management/hr-tools/paid-time-off/999756591/Set-up-a-limited-paid-time-off-policy.htm)
- [G2] [Add or remove employees from your time off policy](https://support.gusto.com/team-management/hr-tools/paid-time-off/1019796181/Add-or-remove-employees-from-your-time-off-policy.htm) (search text)

**Factorial**

- [F1] [How to configure time off allowances](https://help.factorialhr.com/en_US/time-off-settings/about-time-off-allowances)

**Personio**

- [P1] [Create time off policies](https://support.personio.de/hc/en-us/articles/34330701068701-Create-time-off-policies) (search text)
- [P2] [Create time off policies (new experience)](https://support.personio.de/hc/en-us/articles/34330701068701-Create-time-off-policies-new-experience) (search text)
- [P3] [Monthly accrual of holidays from hire date](https://community.personio.de/fid-257/tid-17710) (community, a consultant's answer, July 2025)
- [P4] [Holiday accrual explanation](https://community.personio.com/time-off-attendance-87/holiday-accrual-explanation-2331) (community, search text)
- [P5] [An employer's guide to holiday accrual in the UK](https://www.personio.com/en-gb/hr-lexicon/holiday-accrual/) (search text)
- [P6] [Best-Practice: Finland - Accrual Policies](https://community.personio.com/time-off-attendance-87/best-practice-finland-accrual-policies-150) (community, search text)
- [P7] [Rounding up vacation balance](https://community.personio.com/time-off-attendance-87/rounding-up-vacation-balance-2908) (community, search text)
- [P8] [Manage time off policies (new experience)](https://support.personio.de/hc/en-us/articles/36763680982941-Manage-time-off-policies-new-experience) (search text)
- [P9] [Changing vacation policy at the beginning of the year for employees whose probation period ends in this year](https://community.personio.com/time-off-attendance-87/changing-vacation-policy-at-the-beginning-of-the-year-for-employees-whose-probation-period-ends-in-this-year-1860) (community, search text)
- [P10] [Frequently Asked Questions: Time off and attendance](https://support.personio.de/hc/en-us/articles/6619817395485-Frequently-Asked-Questions-Time-off-and-attendance) (search text)
- [P11] [Personio Basics: Absences, webinar Q&A](https://community.personio.de/product-spotlight-en-260/personio-basics-absences-webinar-recording-questions-answers-14827) (community, search text)
- [P12] [Absence and Accrual Policies](https://community.personio.com/time-off-attendance-87/absence-and-accrual-policies-3562) (community, search text)
- [P13] [How do I prorate leave entitlements at the end of a contract by day, not by month?](https://community.personio.com/time-off-attendance-87/how-do-i-prorate-leave-entitlements-at-the-end-of-a-contract-by-day-not-by-month-2112) (community, search text)

**HiBob** (help.hibob.com)

- [H1] [Set up and manage time off policies](https://help.hibob.com/hc/en-us/articles/4409792243985-Set-up-and-manage-time-off-policies) (search text)
- [H2] [Create and Manage Policies](https://help.hibob.com/en/articles/4566256-create-and-manage-policies) (search text)
- [H3] [Time-Off Glossary](https://help.hibob.com/en/articles/1172398-time-off-glossary) and [H1] (search text)
- [H4] [Implementing rolling carryover (for Swedish customers)](https://help.hibob.com/en/articles/3728676-implementing-rolling-carryover-for-swedish-customers) (search text)
