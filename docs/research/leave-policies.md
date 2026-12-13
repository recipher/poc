# Leave Policies and Entitlements: statutory rules and HR tool models

Research for [#654](https://github.com/recipher/poc/issues/654), part of the Time v2 map ([#653](https://github.com/recipher/poc/issues/653)). It records facts and models. It makes no recommendation.

Vocabulary: a **Holiday** is a public holiday, never annual leave. **Leave** is planned time off. **Absence** is unplanned time off, such as sickness. Statutes and vendors say "annual leave", "vacation", "PTO" or "time off". Where this file quotes them it keeps their words, and otherwise uses Leave and Absence.

**Scope.** Time is a global product, so a Policy has to work per Country, wherever that Country's rules apply. This file therefore covers two things:

- **Part 1:** statutory rules across a representative spread of Countries, chosen to show how far they differ.
- **Part 2:** how HR tools, including global and EOR tools, model Policies across a workforce in many Countries.

Researched December 2026. Primary sources only: government and legislation sites for the statutes, and vendors' own help centres and API docs for the tools. Some sites refused automated fetches (HTTP 403). These were citizensinformation.ie, fairwork.gov.au, the Personio and HiBob help centres, and Deel's help centre. For those, the facts come from the vendor's or government's own page text as returned by search. They are cited to that page, and the file notes where a point was not verified on the page itself.

## 0. Countries in Time's seed

Seeded Workers (`external/time/db/seeded-workers.ts`, 54 Workers) are in 36 Countries:

BE, BO, CL, CM, CO, DO, EC, EG, ES, FR, GB, GT, HN, HR, IE, IS, JP, KZ, LK, MY, NL, NP, PH, PT, PY, SB, SN, TO, TZ, UG, UY, VN, VU, WS, ZA, ZW.

Seeded Legal Entities (`external/time/db/seeded-entities.ts`) are in GB, NL, IE, US, ZA, JP, IN, AU, BR and PT.

The seeded Workers have no Pay group. The Countries covered below are:

- **GB** in depth.
- The EU Worker Countries **NL, IE, FR, ES, BE, PT**. HR is EU too and so has the same floor, but it was not researched separately.
- **JP**.
- **ZA**, which is both a Worker and a Legal Entity Country.
- The Legal Entity Countries **US, AU, BR, IN**. They were chosen because they differ sharply from the rest.

The other 27 seeded Worker Countries were not researched.

## Part 1: Statutory rules

### 1.1 Floors that span Countries

- **EU.** The Working Time Directive 2003/88/EC, Art. 7, says that "every worker is entitled to paid annual leave of at least four weeks", granted "in accordance with the conditions for entitlement … laid down by national legislation and/or practice". The minimum "may not be replaced by an allowance in lieu, except where the employment relationship is terminated". ([EUR-Lex](https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:32003L0088)) Each member state sets its own unit (days or weeks), leave year, and carry-over rules on top of this four-week floor.
- **US.** There is no federal floor. The FLSA "does not require payment for time not worked, such as vacations, sick leave or federal or other holidays" ([US DOL](https://www.dol.gov/general/topic/workhours/vacation_leave)). Any rules come from states, cities and employer policy.

### 1.2 United Kingdom (GB)

- **Minimum.** 5.6 weeks' paid leave a year for almost all workers, including agency, irregular-hours and part-year workers. It is capped at 28 days, so a six-day week still gets 28. ([gov.uk: Holiday entitlement](https://www.gov.uk/holiday-entitlement-rights))
- **Holidays.** Bank holidays need not be given as paid leave. An employer may count them toward the 5.6 weeks. ([gov.uk](https://www.gov.uk/holiday-entitlement-rights))
- **Unit and part-time workers.** The entitlement is in weeks, so it converts to days or hours through the worker's pattern. A three-day week gets 3 × 5.6 = 16.8 days. ([gov.uk](https://www.gov.uk/holiday-entitlement-rights))
- **Two tiers.** Regulation 13 of the Working Time Regulations 1998 gives 4 weeks. Regulation 13A gives the extra 1.6 weeks, which may carry over only where a "relevant agreement" provides for it. ([Working Time Regulations 1998, reg 13](https://www.legislation.gov.uk/uksi/1998/1833/regulation/13); [SI 2023/1426](https://www.legislation.gov.uk/uksi/2023/1426/regulation/3/made))
- **Leave year.** Set by a relevant agreement, such as the contract. Without one, it starts on the employment start date and on each anniversary of it, or on 1 October 1998 for employment that began on or before then. (reg 13(3))
- **Use it in its year.** Leave "may only be taken in the leave year in respect of which it is due". It cannot be paid in lieu except on termination. (reg 13(9))
- **Carry-over.**
  - Leave a worker could not take because of sickness carries forward. It must be taken within 18 months of the end of the leave year in which it arose. (reg 13(15)) gov.uk adds that a regular-hours worker can carry forward up to 20 of the 28 days, and an irregular-hours or part-year worker up to 28. ([SI 2023/1426](https://www.legislation.gov.uk/uksi/2023/1426/regulation/3/made); [gov.uk: Taking sick leave](https://www.gov.uk/taking-sick-leave))
  - Leave that other statutory leave, such as maternity leave, prevented carries forward to the next year. (reg 13(14))
  - Leave also carries forward where the employer failed to give a reasonable opportunity to take it, or failed to tell the worker it would be lost. (reg 13(16)–(18))
- **Accrual and starting part-way through the year.**
  - Regular-hours workers: the employer may use a leave year or accrue 1/12 a month. Someone who starts part-way through the year accrues from their first day, rounded up to the nearest half day.
  - Irregular-hours and part-year workers, for leave years starting on or after 1 April 2024: they must accrue 12.07% of hours worked in each pay period. Half an hour or more rounds up to the nearest hour.
    ([gov.uk: Calculate leave entitlement](https://www.gov.uk/holiday-entitlement-rights/calculate-leave-entitlement))
- **Booking.**
  - A worker must give notice of at least twice the length of the Leave requested.
  - An employer may refuse or cancel Leave, with notice equal to the length of the Leave. It cannot refuse Leave "at all".
  - An employer may require Leave on set days, such as bank holidays or Christmas, and may restrict when Leave is taken.
  - A contract can set other notice terms.
    ([gov.uk: Booking time off](https://www.gov.uk/holiday-entitlement-rights/booking-time-off))
- **Sickness Absence.**
  - The worker self-certifies for 7 days or fewer.
  - A fit note is needed after more than 7 days in a row, counting weekends and bank holidays.
  - Leave keeps accruing during sickness however long it lasts. Sickness during Leave can be treated as sick leave instead.
    ([gov.uk: Taking sick leave](https://www.gov.uk/taking-sick-leave))
- **Statutory Sick Pay.**
  - SSP is paid by the employer for up to 28 weeks ([gov.uk: SSP](https://www.gov.uk/statutory-sick-pay)).
  - From 6 April 2026 it is paid from the first full day of sickness, with the waiting days removed. The lower earnings limit is also removed.
  - The rate is £123.25 a week or 80% of average weekly earnings, whichever is lower.
    ([Employment Rights Act 2025 (Commencement No. 3) Regs 2026, SI 2026/373](https://www.legislation.gov.uk/uksi/2026/373/made); [business.gov.uk: SSP changes](https://www.business.gov.uk/campaign/employment-changes/employers/statutory-sick-pay/))
  - Sickness periods of more than one working day that are 8 weeks or less apart are "linked" ([gov.uk: SSP eligibility](https://www.gov.uk/statutory-sick-pay/eligibility)).

### 1.3 Comparison across Countries

| Country | Minimum Leave                                                                                                                           | Unit                                                                      | Holidays                                                            | Leave year                                                                                              | Pro-rating and accrual                                                                     | Carry-over and expiry                                                                                                 | Sickness Absence                                                                                                                                                  |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **GB**  | 5.6 weeks, capped at 28 days                                                                                                            | weeks                                                                     | may be counted inside the 5.6 weeks                                 | from the start date, or as agreed                                                                       | 1/12 a month, or 12.07% of hours for irregular-hours workers                               | 4 weeks cannot carry over; 1.6 weeks can by agreement; 18 months for sickness                                         | self-certify up to 7 days; SSP from day 1 (2026)                                                                                                                  |
| **NL**  | 4 × the weekly working days or hours (40 h/week gives 160 h)                                                                            | hours or days                                                             | not stated                                                          | calendar year                                                                                           | —                                                                                          | statutory Leave expires on 1 July of the next year (6 months); extra-statutory Leave expires after 5 years            | employer pays at least 70% of wages for up to 104 weeks; report to the company doctor within 1 week; report to UWV at 42 weeks                                    |
| **IE**  | 4 working weeks; or ⅓ of a working week per month with 117+ h; or 8% of hours worked (max 4 weeks); whichever is greatest               | working weeks or hours                                                    | not stated (Holidays are separate under the 1997 Act, not verified) | the leave year, April to March, was not verified                                                        | from the first day of work                                                                 | not verified                                                                                                          | statutory sick leave not verified (citizensinformation.ie refused the fetch)                                                                                      |
| **FR**  | 2.5 _jours ouvrables_ a month, so 30 (5 weeks)                                                                                          | _jours ouvrables_ (Mon–Sat); _jours ouvrés_ allowed if no less favourable | —                                                                   | reference period 1 June to 31 May, unless an agreement sets otherwise; some sectors 1 April to 31 March | monthly accrual; part-time workers accrue at the same rate                                 | carry-over needs agreement; Leave missed through illness gets 15 months from return                                   | Leave accrues at 2 days a month during non-occupational sickness; the sick note goes to the employer and CPAM within 48 h; 3 waiting days for the state allowance |
| **ES**  | 30 _días naturales_                                                                                                                     | calendar days                                                             | —                                                                   | calendar year                                                                                           | —                                                                                          | Leave missed through temporary incapacity can be taken up to 18 months after the end of its year                      | not researched                                                                                                                                                    |
| **BE**  | 20 days on a 5-day week (24 on a 6-day week), so 4 weeks                                                                                | days                                                                      | Holidays are not deducted                                           | earned in the calendar year before the year it is taken                                                 | 2 days per full month worked in the previous year; "supplementary" Leave for starters      | taken within 12 months; generally no carry-over                                                                       | not researched                                                                                                                                                    |
| **PT**  | 22 _dias úteis_                                                                                                                         | working days (Mon–Fri, excluding Holidays)                                | excluded                                                            | calendar year                                                                                           | in the hiring year, 2 days per month up to 20, usable after 6 months                       | a short first year runs to 30 June of the next year; max 30 days a year                                               | not researched                                                                                                                                                    |
| **JP**  | 10 days after 6 months with 80% attendance, rising with service to 20                                                                   | days                                                                      | —                                                                   | the worker's own base date                                                                              | eligibility based on attendance; part-time workers get a proportional grant                | expires after 2 years; employer must make sure 5 days are taken each year                                             | not researched                                                                                                                                                    |
| **ZA**  | 21 consecutive days, or by agreement 1 day per 17 worked                                                                                | consecutive days                                                          | —                                                                   | a 12-month "annual leave cycle" from the start date                                                     | —                                                                                          | must be granted within 6 months of the cycle ending                                                                   | sick leave runs on a **36-month cycle**: the days normally worked in 6 weeks; in the first 6 months, 1 day per 26 worked                                          |
| **US**  | none federally                                                                                                                          | —                                                                         | —                                                                   | —                                                                                                       | —                                                                                          | —                                                                                                                     | none federally; state and city laws apply                                                                                                                         |
| **AU**  | 4 weeks (5 for some shiftworkers); casual workers none                                                                                  | weeks / ordinary hours                                                    | —                                                                   | —                                                                                                       | progressive accrual on ordinary hours; part-time pro rata                                  | annual Leave accumulates (not verified on the page)                                                                   | 10 days of paid personal/carer's leave a year, accruing at 1/26 of ordinary hours and carrying over; then 2 unpaid carer's days per occasion                      |
| **BR**  | 30 _dias corridos_ after a 12-month _período aquisitivo_                                                                                | calendar days                                                             | —                                                                   | per worker: 12 months accrued, then taken within the next 12                                            | reduced for unjustified absences: 24 days at 6–14, 18 at 15–23, 12 at 24–32, none above 32 | must be taken within the 12-month _período concessivo_; may be split into up to 3 parts (one ≥14 days, the others ≥5) | not researched                                                                                                                                                    |
| **IN**  | 1 day per 20 days worked, once 180+ days are worked in a calendar year (OSH Code, from 21 Nov 2025; it was 240 under the Factories Act) | days                                                                      | Holidays at either end are excluded (Factories Act)                 | calendar year                                                                                           | earned on days worked                                                                      | carry forward capped at 30 days; the excess can be encashed                                                           | not researched                                                                                                                                                    |

Sources for the table:

- **NL:** [business.gov.nl: holiday entitlement](https://business.gov.nl/staff/terms-of-employment/holiday-entitlement-for-employees/); [business.gov.nl: sick pay](https://business.gov.nl/regulations/sick-pay/); [business.gov.nl: reporting illness](https://business.gov.nl/regulations/reporting-employee-illness-recovery/)
- **IE:** [WRC: Annual leave](https://www.workplacerelations.ie/en/what_you_should_know/leave/annual-leave/)
- **FR:** [service-public: congés payés](https://www.service-public.gouv.fr/particuliers/vosdroits/F2258); [ameli: arrêt maladie](https://www.ameli.fr/assure/droits-demarches/maladie-accident-hospitalisation/arret-travail-maladie/arret-travail-maladie-salarie)
- **ES:** [Estatuto de los Trabajadores, art. 38 (BOE)](https://www.boe.es/buscar/pdf/1995/BOE-A-1995-7730-consolidado.pdf)
- **BE:** [employment.belgium.be: minimum paid annual holidays](https://employment.belgium.be/en/themes/international/posting/working-conditions-be-respected-case-posting-belgium/minimum-paid)
- **PT:** [Código do Trabalho (Diário da República)](https://diariodarepublica.pt/dr/legislacao-consolidada/lei/2009-34546475); [gov.pt: Trabalhar em Portugal](https://www.gov.pt/guias/trabalhar-em-portugal)
- **JP:** [MHLW: Understanding and Utilizing Labor Laws (2026)](https://www.mhlw.go.jp/content/001762303.pdf); [MHLW: Model Rules of Employment](https://www.mhlw.go.jp/content/001456903.pdf)
- **ZA:** [Basic Conditions of Employment Act (labour.gov.za)](https://www.labour.gov.za/DocumentCenter/Acts/Basic%20Conditions%20of%20Employment/Act%20-%20Basic%20Conditions%20of%20Employment.pdf); [Basic Guide to Annual Leave](https://www.labour.gov.za/DocumentCenter/Pages/Basic-Guide-to-Annual-Leave.aspx)
- **AU:** [Fair Work: paid sick and carer's leave](https://www.fairwork.gov.au/leave/sick-and-carers-leave/paid-sick-and-carers-leave); [Fair Work: NES fact sheet](https://www.fairwork.gov.au/tools-and-resources/fact-sheets/minimum-workplace-entitlements/introduction-to-the-national-employment-standards)
- **BR:** [MTE: perguntas frequentes](https://www.gov.br/trabalho-e-emprego/pt-br/acesso-a-informacao/acoes-e-programas/programas-projetos-acoes-obras-e-atividades/proteja/duvidas-frequentes); CLT arts. 130 and 134
- **IN:** [PIB: Labour Codes effective](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2192463&reg=48&lang=2); [MoLE: OSH Code FAQs](https://www.labour.gov.in/static/uploads/2026/01/fb8c6466d0d6a7ed581bcb2bee34694c.pdf); [Factories Act 1948 (India Code)](https://www.indiacode.nic.in/bitstream/123456789/22105/1/the_factories_act,_1948.pdf)

### 1.4 What varies by Country

These are observations from the table above.

- **Unit.**
  - Weeks: GB, AU, IE, and the EU floor.
  - Working days: PT, BE, and FR's _jours ouvrés_.
  - Six-day working days: FR's _jours ouvrables_.
  - Calendar days: ES, BR.
  - Consecutive days: ZA.
  - Hours: NL (as an option), IE (8% of hours), and GB for irregular-hours workers (12.07%).
  - Days per days worked: IN (1 per 20), ZA (1 per 17, as an alternative).
  - A weeks-based entitlement needs the worker's working pattern to turn into days or hours.
- **Holidays.** PT excludes Holidays from working days, and BE does not deduct them. GB lets an employer count bank holidays inside the statutory 5.6 weeks.
- **Leave year.** It differs in several ways:
  - Calendar year: NL, ES, PT, IN.
  - A fixed non-calendar period: FR, 1 June to 31 May.
  - Per worker, from the start date or a base date: GB by default, JP, ZA, BR.
  - Earned in one year and taken in the next: BE, IN, and BR's acquisition then concession periods.
- **Eligibility and qualifying periods.**
  - JP: 6 months' service and 80% attendance.
  - IN: 180 days worked.
  - BR: 12 months.
  - PT: 6 months before first-year Leave can be used.
  - GB and IE: from day one.
- **Carry-over and expiry.**
  - No carry-over: GB's 4 weeks, BE.
  - 6 months: NL statutory Leave, ZA.
  - 2 years: JP.
  - Uncapped accumulation: AU annual Leave (not verified).
  - Capped at 30 days: IN.
  - A separate longer window for Leave lost to sickness: GB 18 months, ES 18 months, FR 15 months.
- **Statutory Leave and contractual Leave behave differently.**
  - GB: 4 weeks versus 1.6 weeks.
  - NL: statutory Leave expires after 6 months, extra-statutory Leave after 5 years.
  - FR, PT, and others: collective agreements add to the statutory minimum.
- **Sickness.** Each Country has its own model:
  - GB: self-certify up to 7 days, then a fit note; SSP from day 1.
  - FR: notice within 48 h; 3 waiting days.
  - NL: 70% pay for up to 104 weeks, with reports at 1 week and 42 weeks.
  - ZA: a 36-month sick-leave cycle.
  - AU: 10 days a year that carry over.
  - US: none federally.

## Part 2: How HR tools model it

### 2.1 Comparison of tools

| Tool          | Type and category                                                                                                              | Policy (the rules)                                                                                                                                                                                                                            | How a worker gets a Policy                                                                                                                                                                                                                                                                                                                                                                           | One per type?                                                                 | Approval                                                                                   | Holidays                                                                                 |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| **BambooHR**  | "time off category"                                                                                                            | "time off policy" in a category: accrual, flexible (tracks use only, no balance) or manual (admin adjustments); accrual settings include waiting periods, caps, carry-over (max and expiry) and tenure milestones                             | Explicit assignment with an `effectiveDate` (the accrual basis date, not before hire). Open-ended; a new assignment in the same category end-dates the old one. Statuses ACTIVE, ARCHIVED, SUPERSEDED; accruals recalculated from the effective date                                                                                                                                                 | one assignment per category at a time                                         | approver(s) set on the account, optional multi-level                                       | company holidays default a request's amount to 0; EOR holiday calendars are kept by hand |
| **Personio**  | "absence type" or "time off type": half-days, substitutes, certificates, whether approval is needed                            | "accrual policy" or "time off policy": entitlement, granting cadence (yearly, half-yearly, quarterly, monthly), proration for new hires, and whether Holidays count against the balance                                                       | Assigned to the employee's profile per type ("Change accrual policy" from a date). Personio staff in its community suggest a separate absence type per Country where carry-over differs                                                                                                                                                                                                              | —                                                                             | approval workflow per time off type; group-specific rules override the default             | "bank holiday calendars" assigned to the company or to specific offices                  |
| **HiBob**     | "policy type" (Holiday, Sick, Parental…): unit days or hours; the employee requests against the type and never sees the policy | "policy" in a type: allowance (base annual, ratio of hours worked, or unlimited), accrual (granted up front or earned), proration (part-time, joiners, leavers), cycle (can't change once anyone is assigned); new-hire blocking              | Admins assign employees per type from a date, or from presets such as the start date or the next cycle start; bulk assign and unassign                                                                                                                                                                                                                                                               | "an employee can have one policy per type"                                    | per **policy**, not type; "no approval required" for some employees; bulk approver changes | —                                                                                        |
| **Factorial** | "absence type": default types are holidays, sick, maternity/paternity; custom types are allowed                                | "time off policy" holding one or more "allowances" (counters): fixed balance, based on time worked, or overtime; days or hours; cycle start and duration; seniority tiers; blackout dates; each absence type sits in one allowance per policy | Every employee starts on the default policy. Admins add employees to a policy, e.g. "based on location, contract, or other criteria"                                                                                                                                                                                                                                                                 | "an employee can only be assigned to one time off policy", covering all types | "Approval groups" in the policy                                                            | —                                                                                        |
| **Workday**   | "time off type", with "time offs" under it; "leave types" for leaves of absence                                                | "time off plan": balance period (plan year), period schedule, unit, accruals, upper and lower limits, carry-over limit and expiry; effective-dated                                                                                            | **Eligibility rules, not assignment.** A plan has a worker type, a list of countries or country regions it applies in, and eligibility criteria; time-off or accrual rules can override the plan's. Country filtering happens first; for worker-based plans the location comes from the primary position. Workday advises using Country and Country Region rather than work location for leave rules | —                                                                             | business processes                                                                         | —                                                                                        |

Sources for the table:

- **BambooHR:** [Assign Employee Time Off Policy (API)](https://documentation.bamboohr.com/reference/assign-employee-time-off-policy); [FAQ: Time Off Troubleshooting](https://help.bamboohr.com/s/article/1478228); [Approve Time Off](https://help.bamboohr.com/s/article/788839); [Request Time Off](https://help.bamboohr.com/s/article/640810); [EOR time off](https://help.bamboohr.com/s/article/2081331)
- **Personio:** [Create time off policies](https://support.personio.de/hc/en-us/articles/34330701068701-Create-time-off-policies); [FAQ: absences](https://support.personio.de/hc/en-us/articles/6619817395485-FAQ-Absences-and-attendance); [Absence API: type configuration](https://developer.personio.de/changelog/absence-api-absence-type-configuration); [community: per-Country absence types](https://community.personio.com/attendances-absences-87/global-carryover-limits-515). The help-centre fetch was blocked, so these facts come from the pages' text as returned by search. The community thread is Personio staff answering customers, which is lower trust.
- **HiBob:** [Set up and manage time off policies](https://help.hibob.com/hc/en-us/articles/4409792243985-Set-up-and-manage-time-off-policies); [Time off glossary](https://help.hibob.com/en/articles/4567816-time-off-glossary); [Explore Time off API](https://apidocs.hibob.com/docs/explore-time-off-api). The fetch was blocked, so these facts come from the page text as returned by search.
- **Factorial:** [How to create and assign time off policies](https://help.factorialhr.com/how-to-create-and-assign-time-off-policies?kb_language=en_US); [About time off allowances](https://help.factorialhr.com/en_US/time-off-settings/about-time-off-allowances); [FAQ about time off settings](https://help.factorialhr.com/en_US/time-off-settings/faq-about-time-off-settings)
- **Workday:** [Time Off Plans and Components](https://doc.workday.com/workday-education/en-us/course-manuals/absence-for-administrators/time-off-plans-and-components.html); [Concept: Eligibility for Time Off Plans](https://doc.workday.com/admin-guide/en-us/human-capital-management/absence/time-off/set-up-time-off/dan1370797341074.html); [Leave of Absence](https://doc.workday.com/workday-education/en-us/course-manuals/absence-for-administrators/leave-of-absence.html)

### 2.2 Global and EOR tools: Countries and statutory defaults

- **Remote (EOR).**
  - Remote publishes a per-Country guide to statutory annual leave, with minimums and carry-over ([guide](https://support.remote.com/eor/employee-time-and-attendance/guide-annual-leave-by-country)).
  - For EOR employees, Remote's data is the source of truth for Holidays, carry-over and minimums, and it drives payroll ([HiBob sync](https://support.remote.com/platform/hris-integrations/employee-time-off-sync-with-hibob-integration)).
  - On top of that, an employer adds **custom leave**: a category with one or more policies. Each policy has an amount, first-year proration, accrual (lump sum or monthly), and tenure-based extra days.
  - A custom-leave policy is assigned to "All current employees" or to chosen people. It is **not** assigned by Country automatically, and new hires must be added by hand.
  - Custom leave does not carry over and is not paid out.
  - Remote's own example of different policies in one category is extra days for Countries "where statutory time off is not as generous".
    ([custom leave](https://support.remote.com/hc/en-us/articles/28499894786189-How-to-award-custom-leave-types-to-employees))
- **Deel.**
  - For EOR workers, the allowance comes from the contract, with each Country's statutory minimum listed "on top of public holidays" ([help](https://help.letsdeel.com/hc/en-gb/articles/4414083639569-How-many-holidays-do-I-have-)).
  - Deel's guide to custom policies recommends a "base allowance with an additional allowance" setup: statutory rules plus a separate extra allowance ([help](https://help.letsdeel.com/hc/en-gb/articles/13852257472401-How-to-Create-a-Custom-Time-Off-Policy-for-Workers)).
  - Approval policies come pre-created and can be edited but not deleted ([help](https://help.letsdeel.com/hc/en-gb/articles/26275567930769-How-to-Configure-Time-Off-Approval-Policies)).
  - The fetches were blocked, so these facts come from the page text as returned by search.
- **Rippling.** Its help centre did not surface. Only marketing pages were found, which say policies are applied through groups built from attributes such as location, department and tenure, with templates by jurisdiction. That is low trust, and the help-centre docs were not verified.
- **Workday.** Country is a first-class eligibility filter on a time off plan, and leave types can be restricted by country (see the table in 2.1).

### 2.3 Patterns across the tools

These are observations, not recommendations.

- **Two layers.** Every tool splits a **type or category**, which the worker picks when requesting, from a **policy or plan**, which holds the numbers: amount, unit, accrual, cycle, carry-over, caps and proration.
  - HiBob, BambooHR and Personio allow one policy per type per worker.
  - Factorial allows one policy per worker, covering every type.
  - Workday does not assign plans. A worker is in every plan they are eligible for.
- **How a policy reaches a worker.**
  - Explicit, effective-dated assignment: BambooHR, HiBob, Personio, Factorial, Remote. Each starts from a date, such as the hire date or the next cycle, and keeps the old assignment as history.
  - Rule-based eligibility: Workday, with Country, worker type and criteria. Rippling says the same in its marketing.
  - Factorial adds a default policy that every new employee lands in.
- **Where policies attach.**
  - No tool puts a Leave policy on the legal employer directly.
  - Grouping is by Country or Country region (Workday), office or location (Personio's Holiday calendars; Factorial's examples), or arbitrary groups and attributes.
  - Holiday calendars attach per office or workplace (Personio).
- **Country defaults combined with employer policy.**
  - EOR tools treat the statutory minimum as a Country-owned floor and let the employer add a separate allowance on top: Remote's custom leave, Deel's "base allowance with an additional allowance".
  - The HRIS tools have no built-in statutory floor that was found. The admin builds per-Country policies or types. Personio's own staff suggest one absence type per Country where rules differ.
- **What varies per Country and what is shared.**
  - **Varies:** minimum entitlement, unit, leave year or cycle start, qualifying period, carry-over and expiry, Holiday calendars, and the sickness model.
  - **Shared**, or set by the employer: the type list itself (Holiday, Sick, Parental, Unpaid…), the approval workflow, which BambooHR and Personio set account-wide or per type, extra contractual days, and tenure milestones.
- **Balance mechanics** the tools share:
  - Accrual is either granted up front or earned per period.
  - Proration applies to joiners, leavers and part-time workers.
  - Carry-over has a cap and an expiry date.
  - Negative balances are allowed by default in BambooHR. Workday uses a lower limit, with anything below it unpaid.
  - Unlimited or "flexible" types track use only, with no balance.
- **Approval** is set per type (Personio), per policy (HiBob, Factorial's approval groups), or account-wide with multiple levels (BambooHR). It can be skipped for some workers, such as admins and executives (HiBob, Personio). A workflow with no steps auto-approves (Personio).
