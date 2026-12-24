# How leave products model service tables and anniversary years

Research for [#1197](https://github.com/recipher/poc/issues/1197), part of the map [Leave years per Worker and Allowances by length of service in Time](https://github.com/recipher/poc/issues/1195). It records how other products work. It makes no recommendation.

**Question.** How do established leave products model (a) an allowance that grows with length of service and (b) a leave year that starts on each employee's anniversary?

**Date.** 2026-12-24.

**Vocabulary.** The terms follow [Time's glossary](../glossary/time.md): an **Allowance** is the Policy's figure for a full Leave year, an **Entitlement** one Worker's figure for one Leave year, a **Balance** what's left of it. A **step** here is one length of service and what it gives. Products call steps "milestones", "tenure periods", "years of service rules" or "bands".

## Method and source limits

Eight products: Workday, Oracle Fusion Cloud HCM, BambooHR, Gusto, Factorial, HiBob, Personio and Timetastic. The first seven have a service table. Timetastic has none, and is here for its per-person leave year. Every source is on the vendor's own site. The marks on a claim say how it was read:

- **No mark:** read on the page or in the document itself. That covers Workday's Administrator Guide and one course manual, Oracle's guide and release note, BambooHR's API reference, Gusto's policy article, two Factorial articles, and Timetastic's help article. For Gusto, Factorial, Timetastic and Oracle's release note, a fetch tool returned extracts, not the whole page.
- **(search text):** the vendor's page as a search engine returned it, not read directly, so lower confidence. This covers all of HiBob and Personio (their help centres refuse automated fetches), BambooHR's help centre (the page loaded empty), Workday's calculations manual (404), and the other Gusto and Factorial articles. The wording is paraphrased.
- **(secondary, lower confidence):** not product documentation: a community forum answer or a vendor's blog.
- **Not documented:** not found in the documentation reached. It doesn't mean the product can't do it.

## Comparison

### The service table

| Product    | Threshold                                                                         | What a step gives                                                                                 | Cap                                                                     | When a step reached mid-year counts                                                                                                                  |
| ---------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workday    | A number the admin's calculation returns; the example uses whole years [W1]       | A total per accrual period, looked up in a table; or a separate accrual on top of a base one [W1] | None on the table; its last row holds. Balance limits are separate [W2] | From the accrual period whose end date falls past the threshold [W1], or whose first day does [W3] (search text). No blend within a period was found |
| Oracle     | A band "greater than or equal to" and "less than" a length, in a chosen unit [O1] | A total rate for the band, with its own carry-over maximum and ceiling [O1]                       | The last band is open-ended; each band has a ceiling [O1]               | The date rule on the band decides, such as as-of-event date or end of year [O1]. Proration between bands needs a formula [O1][O2]                    |
| BambooHR   | A milestone after a time from hire [B1] (search text)                             | **A total**, "not just the additional amount" [B2] (search text)                                  | Not documented for the table                                            | **A setting:** split at the anniversary, or from the end of the accrual period [B1] (search text)                                                    |
| Gusto      | Years worked [G1]                                                                 | **A total** of hours per year [G1]                                                                | "Max hours accrued per year", changeable per milestone [G1]             | **Fixed rule:** from the next pay period; the period holding the anniversary "accrues at their previous rate" [G1]                                   |
| Factorial  | **Years or months** [F1]                                                          | **An addition** to the base allowance [F1]                                                        | "Maximum allowance days" per step, carried-over days included [F1]      | **A setting:** start of the corresponding cycle, start of the following cycle, or the day it is reached [F1]                                         |
| HiBob      | Years [H1] (search text)                                                          | **An addition** of days or hours [H1][H2] (search text)                                           | Not documented                                                          | **A setting:** the cycle start date or the work anniversary [H1] (search text). Whether the addition is prorated: not documented                     |
| Personio   | Years; a one-off rule, or one recurring every so many years [P1] (search text)    | **A permanent addition** of days or hours [P1] (search text)                                      | A recurring rule can stop after a number of years [P1] (search text)    | **A setting:** the work anniversary, or the start of the granting year after it [P1] (search text). Whether the addition is prorated: not documented |
| Timetastic | No table found. An admin sets each person's allowance [T1] (search text)          | Not applicable                                                                                    | Not applicable                                                          | Not applicable                                                                                                                                       |

### The anniversary year and the service date

| Product    | Anniversary year beside a fixed one                                                                                                                                   | Offset from the hire date                                                                                                                | Service from another date                                                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workday    | Yes: a plan's balance period, such as current calendar year or "Anniversary Balance Period (based on Hire Date)" [W4]                                                 | For the grant, yes: the first accrual date is a calculation, such as hire date plus 30 days [W3]. For the balance period: not documented | Yes: a Continuous Service Date, "to give credit for past employment", and a separate Time Off Service Date [W5]                                                             |
| Oracle     | Yes: a plan term of "Calendar year" or "Anniversary year" [O1]                                                                                                        | By formula: an "Anniversary Event" formula returns the date the plan restarts [O1]. A plain number of months: not documented             | Yes: a continuous service date on the enrolment. It changes length of service, waiting and vesting, but "doesn't affect the accrual term" [O1]                              |
| BambooHR   | Partly: accruals can recur on the anniversary [B2] (search text), and may start from the hire date or a set date [B3]. An anniversary carry-over date: not documented | Not documented for a year. The first accrual can wait for a time after hire [B1] (search text)                                           | Not documented for milestones. The policy's start date can be moved, but not before the hire date [B4]                                                                      |
| Gusto      | Yes: reset "On each employee's start date" or "On the same date for everyone" [G1]                                                                                    | Not documented                                                                                                                           | Not documented. A rehire date replaces the original hire date [G2] (search text)                                                                                            |
| Factorial  | Not documented. A cycle starts in a month chosen for the allowance [F2]                                                                                               | Not documented                                                                                                                           | A "seniority date" is used to calculate tenure and policy eligibility, with its own view and edit permissions [F3] (search text). That tenure periods read it is not stated |
| HiBob      | Yes: the activity period can start on "every employee anniversary" [H3] (search text)                                                                                 | Not documented                                                                                                                           | Not documented for the rule. The API has an original start date and days of previous service [H4] (search text), with no stated link to time off                            |
| Personio   | Yes: the accrual year starts on 1 January, or on the work anniversary (carried over from [the accrual study][accrual]; re-checked in part) [P1] (search text)         | Not documented                                                                                                                           | No: the hire date is the reference point for tenure [P2] (search text). A community answer says to change the hire date itself [P3] (secondary, lower confidence)           |
| Timetastic | Each person has their own leave year start, set by hand [T2]. It isn't tied to the hire date in the documentation                                                     | Any start can be chosen by hand [T2]                                                                                                     | Not applicable                                                                                                                                                              |

[accrual]: https://github.com/recipher/poc/blob/research/accrual-in-leave-products/docs/research/accrual-in-leave-products.md

### Changes and what people see

| Product    | Hire date corrected                                                                                                                                                                                                                                           | Fixed and anniversary year switched with people on it                                                                                                                                                                                      | What the employee and manager see of a coming step                                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workday    | The Continuous Service Date follows it only while the two are equal [W5]. The effect on balances: not documented for a correction. Other retroactive changes recalculate, except before the last stored balance, where an admin must recalculate by hand [W6] | The balance period "isn't effective dated": a new one applies "starting on the date you created the time off plan" [W2]                                                                                                                    | A Balance as of a chosen date, for workers, managers and administrators [W2]. No mention of a step: not documented                                                                                    |
| Oracle     | On monthly anniversary accrual, a changed anniversary date makes the accrual process **error**. An admin deletes the accruals and the enrolment, re-enrols, and runs it again [O3]. For other plans: not documented                                           | Not documented                                                                                                                                                                                                                             | A "Projected Balances" section when recording an absence can be shown or hidden [O1]. No mention of a step: not documented                                                                            |
| BambooHR   | Not documented for the hire date. Moving the policy's start date recalculates accruals from the earliest date affected, through the API [B4]; the help centre says extra past accruals stay until adjusted by hand [B2] (search text)                         | Not documented                                                                                                                                                                                                                             | A calculator gives the Balance on a future date, listing the accruals before it [B5] (search text). A step isn't named: not documented                                                                |
| Gusto      | Remove the person from the policy and re-add them with the right date; the history repopulates, and the gap is "manually adjust[ed]" [G1]                                                                                                                     | The accrual method, waiting period and limits can change "at any time" [G1]. Changing the reset date: not documented                                                                                                                       | Their accrual rate, from which they can estimate a future Balance themselves [G3] (search text). A coming step: not documented                                                                        |
| Factorial  | Not documented                                                                                                                                                                                                                                                | Ruled out for the cycle: "Cycles can no longer be edited once the allowance has been created" [F2]                                                                                                                                         | The Balance forecast at a request's end date [F4] (search text). A coming step: not documented                                                                                                        |
| HiBob      | Not documented                                                                                                                                                                                                                                                | The cycle is locked once anyone is assigned [H1] (search text). A guide moves a site from calendar to anniversary cycles with a short **"bridging" cycle** up to each anniversary, lifting the carry-over cap meanwhile [H3] (search text) | Only the current cycle: later cycles aren't forecast [H5] (search text). A setup preview shows when and by how much each increment raises the allowance [H6] (search text); who sees it is not stated |
| Personio   | **Recalculated from the new date.** Moving it six years later removes six years of entitlements, and can leave the Balance negative [P2] (search text)                                                                                                        | Not documented as a setting change. A new policy is assigned from the hire date, the current or next period, or a set date [P4] (search text)                                                                                              | Not documented                                                                                                                                                                                        |
| Timetastic | Not documented                                                                                                                                                                                                                                                | Changing a person's leave year **deletes all their booked time off**: "we have to delete all time off booked for that employee" [T2]                                                                                                       | Not applicable                                                                                                                                                                                        |

## Where the products agree

1. **A table is a short list of steps on the policy, keyed to length of service, nearly always in years.** All seven with a table work this way. None documents a table on the person.
2. **An anniversary year is a choice beside a fixed one, made for the whole policy.** Workday, Oracle, Gusto, HiBob and Personio offer both. Timetastic sets the year per person instead.
3. **The table and the year are separate settings.** No product documents a table as needing an anniversary year. BambooHR, HiBob, Factorial and Personio each have a setting for when a step counts, which matters most where the two don't line up.
4. **No product documents an offset in months as a plain setting.** Where one can be had, it is a calculation (Workday's first accrual date [W3], Oracle's anniversary formula [O1]) or a start chosen by hand for each person (Timetastic [T2]).
5. **A corrected start date or a changed year is where products are weakest.** The documented answers are an error to clear by hand (Oracle), removing and re-adding the person (Gusto), a cycle that can't change (Factorial, HiBob) and deleted bookings (Timetastic). Personio alone documents a plain recalculation from the new hire date.
6. **No product documents showing a Worker a step before it comes.** The nearest is a Balance on a future date (Workday, BambooHR), which would include a step without naming it.

## Where they differ

- **Total or addition.** BambooHR, Gusto and Oracle take the total at each step. Factorial, HiBob and Personio add to a base. Workday's lookup returns whatever the admin's table holds, and its example adds a service accrual to a standard one [W1].
- **How additions stack.** Personio's rules are cumulative: two 24-hour rules, after one year and after two, give 48 hours [P3] (secondary, lower confidence). HiBob's example of 2 more days at 2 years, then 1 more at 3, reads the same way [H6] (search text), but it doesn't say so outright. Factorial assigns a person to one tenure period, moving them to the best fit if theirs is deleted [F1], which suggests its additions replace each other. It doesn't say so.
- **A repeating rule.** Only Personio documents one: so many days every so many years, with an optional end [P1] (search text). Elsewhere each step is a row.
- **When a mid-year step counts.** There are four answers:
  - the start of the year it falls in, so apparently before it is reached (Factorial's "corresponding cycle"; the article doesn't explain the option)
  - the day it is reached (Factorial, HiBob, Personio)
  - the start of the next year (Factorial, HiBob, Personio)
  - by accrual period: split at the anniversary (BambooHR), or from the next period (Gusto, and BambooHR's other option)
- **Blending.** Only BambooHR documents a split by days as a setting, and only within one accrual period. Oracle documents a formula that weights each band by the time spent in it, with grades as its example [O2]. Whether "the day it is reached" gives the whole addition or a share of it isn't documented by Factorial, HiBob or Personio.
- **What an earlier service date changes.** Oracle is explicit: length of service, waiting and vesting, but not when the year starts [O1]. Workday keeps two dates, and leaves the admin to choose which one each calculation reads [W5]. In Personio the hire date does everything.
- **What a rehire does.** Workday resets the Continuous Service Date to the rehire date. Its example worker falls from the higher rate to the lower one, unless the plan reads the date in force in each period [W1]. Its troubleshooting guide lists lost accruals after service date changes as a known problem [W7].

## Details worth keeping

- **29 February.** Oracle treats a hire on 29 February as 28 February in years without one [O3]. It is the only statement found on the anniversary itself.
- **Short months.** Workday's accrual for a date on the 31st lands on the last day of a shorter month [W3].
- **The changeover year.** HiBob's example: an anniversary on 15 February gives the 2019 calendar cycle, a bridging cycle from 1 January to 14 February, then anniversary cycles. The guide sets the carry-over cap to 999 during the change so that nobody loses days [H3] (search text). What allowance the bridging cycle gives is not documented.
- **Carry-over on an anniversary year.** Gusto doesn't support it where the whole amount is given at once: "Carryover is not supported for anniversary all-at-once policies" [G1]. Workday advises against one carry-over report for anniversary plans, because of its processing time [W4].
- **Moving everyone on one date.** BambooHR's steps follow each anniversary. To move everyone on 1 January, it suggests one policy per milestone, reassigned each year [B2] (search text).
- **Changing the table.** Personio recalculates the entitlement and accruals so far when tenure rules change [P4] (search text). BambooHR applies a policy change to future accruals only, unless an admin refreshes the history [B2] (search text).
- **Reporting.** HiBob's balance report has a separate Years of Service column for the extra days [H5] (search text).

## Not documented

- Whether an addition that counts from the anniversary is prorated in that year (Factorial, HiBob, Personio).
- What a corrected hire date does to earlier years, or to days already carried over, in any product.
- What a joiner or leaver gets in a year with a step, in any product.
- Whether Factorial's tenure periods read its seniority date, and whether HiBob's rules read an original start date or previous service.
- How a manager sees people whose leave years differ, or a coming step.
- What switching between a fixed and an anniversary year does to Entitlements, outside HiBob's guide and Workday's note.

## Sources

**Workday** (doc.workday.com)

- [W1] [Example: Configure Accruals Relative to Hire Date and Years of Service](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/examples-time-off-setup/dan1370796793598.html)
- [W2] [Create Time Off Plans That Track Balances](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/set-up-time-off/dan1370797346658.html)
- [W3] [Create Accruals](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/set-up-accruals-period-schedules-and-balances/dan1370796793888.html); for a lookup by the first day of the period, [Calculations for Time Off Plans](https://doc.workday.com/workday-education/en-us/course-manuals/absence-for-administrators/calculations-for-time-off-plans.html) (search text)
- [W4] [Time Off Plans and Components](https://doc.workday.com/workday-education/en-us/course-manuals/absence-for-administrators/time-off-plans-and-components.html) (course manual)
- [W5] [Change Worker Service Dates](https://doc.workday.com/admin-guide/en-us/human-capital-management/staffing/basic-staffing-information/dan1370797452783.html)
- [W6] [FAQ: Time Off Balances](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/time-off-plan-balances/tef1502717438935.html)
- [W7] [Troubleshooting: Time Off](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/troubleshooting-time-off/pqx1582120569337.html)

**Oracle Fusion Cloud HCM** (docs.oracle.com)

- [O1] [Implementing Absence Management](https://docs.oracle.com/en/cloud/saas/human-resources/faiam/implementing-absence-management.pdf) (PDF): anniversary event formula, page 35 of the file; length-of-service factors, 53 to 54; accrual term, 96 to 97; accrual bands, 100 to 101; projected balances, 149
- [O2] [Global Absence Accrual Matrix Formula](https://docs.oracle.com/en/cloud/saas/human-resources/oapff/global-absence-accrual-matrix.html)
- [O3] [Anniversary Year Plan Enhancement](https://docs.oracle.com/en/cloud/saas/readiness/hcm/24d/amg-24d/24D-absence-mgmt-wn-f34923.htm) (release 24D)

**BambooHR**

- [B1] [FAQ - Time Off Troubleshooting](https://help.bamboohr.com/s/article/1478228) (search text)
- [B2] [My employee's time off balance looks incorrect](https://help.bamboohr.com/s/article/1656956) and [B1] (search text)
- [B3] [More Flexibility for Employee Time Off Accrual Policy Start Dates](https://www.bamboohr.com/product-updates/more-flexibility-for-employee-time-off-accrual-policy-start-dates) (carried over from [the accrual study][accrual], not re-read)
- [B4] [Update Employee Time Off Policy Assignment](https://documentation.bamboohr.com/reference/update-employee-time-off-policy-assignment) (API reference)
- [B5] [Employee Access Manual](https://help.bamboohr.com/s/article/639584) (search text)

**Gusto** (support.gusto.com)

- [G1] [Set up a limited paid time off policy](https://support.gusto.com/team-management/hr-tools/paid-time-off/999756591/Set-up-a-limited-paid-time-off-policy.htm)
- [G2] [Dismiss and rehire US employees](https://support.gusto.com/article/110807134100000/Dismiss-and-rehire-employees) (search text)
- [G3] [Request and manage time off (for employees)](https://support.gusto.com/article/999877041000000/request-and-manage-time-off-for-employees) (search text)

**Factorial** (help.factorialhr.com)

- [F1] [About tenure periods](https://help.factorialhr.com/about-tenure-periods)
- [F2] [How to configure fixed balance time off allowance](https://help.factorialhr.com/en_US/time-off-settings/how-to-configure-fixed-balance-time-off-allowance)
- [F3] [Employee permissions](https://help.factorialhr.com/en_US/organisation/employee-permissions) (search text)
- [F4] [How to configure time off allowances](https://help.factorialhr.com/en_US/time-off-settings/about-time-off-allowances) (search text)

**HiBob** (all search text)

- [H1] [Set up and manage time off policies](https://help.hibob.com/hc/en-us/articles/4409792243985-Set-up-and-manage-time-off-policies)
- [H2] [Time off glossary](https://help.hibob.com/en/articles/4567816-time-off-glossary)
- [H3] ["What if?" — Guidelines and Best Practices for Time Off](https://help.hibob.com/en/articles/3629860-what-if-guidelines-and-best-practices-for-time-off)
- [H4] [Create an employee (API)](https://apidocs.hibob.com/docs/create-employee)
- [H5] [Time off reports](https://help.hibob.com/hc/en-us/articles/4409791996945-Time-off-reports) and [How do I manage my time off as an employee?](https://help.hibob.com/en/articles/3532521-how-do-i-manage-my-time-off-as-an-employee)
- [H6] [Create and Manage Policies](https://help.hibob.com/en/articles/4566256-create-and-manage-policies) and [Time-Off Glossary](https://help.hibob.com/en/articles/1172398-time-off-glossary). The search summary didn't say which of HiBob's articles each example came from

**Personio** (search text)

- [P1] [Create time off policies (new experience)](https://support.personio.de/hc/en-us/articles/34330701068701-Create-time-off-policies-new-experience)
- [P2] [Manage employment changes](https://support.personio.de/hc/en-us/articles/34554225234845-Manage-employment-changes)
- [P3] Community: [Vacation policy with increasing number of days](https://community.personio.de/questions-answers-about-personio-257/vacation-policy-with-increasing-number-of-days-of-vacation-depending-on-the-length-of-tenure-16518) and [Time off adjustment](https://community.personio.de/questions-answers-about-personio-257/time-off-adjustment-17783) (secondary, lower confidence). The search summary didn't say which thread each answer came from
- [P4] [Manage time off policies (new experience)](https://support.personio.de/hc/en-us/articles/36763680982941-Manage-time-off-policies-new-experience)

**Timetastic**

- [T1] [Unlimited allowance](https://help.timetastic.co.uk/hc/en-us/articles/115004926674-Unlimited-allowance) (search text). Its [blog on long-service rewards](https://timetastic.co.uk/blog/long-term-service-rewards) says long service often adds up to about 5 days, and gives no way to set it up (secondary, lower confidence)
- [T2] [Leave years: setting and updating your start/finish dates](https://help.timetastic.co.uk/en/articles/13193400-leave-years-setting-and-updating-your-start-finish-dates)
