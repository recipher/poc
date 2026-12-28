# Which annual leave Policy changes would help the most countries?

_Superseded on 28 December 2026 by [Which Countries' statutory leave can Time's Policies hold?](country-leave.md): most of the gaps below have since been built._

**18 December 2026.** Start with **when a Worker earns leave**. Eight countries in the [ten-country study](annual-leave-rules-hard-countries.md#summary) need more than a pro-rated annual Allowance. Seven have rules about how leave is taken. These are overlapping counts of product gaps in a deliberately difficult sample. They neither measure worldwide demand nor establish legal compliance. The study's [source limitations](annual-leave-rules-hard-countries.md#claims-i-could-not-verify) still apply.

Together, earning and scheduling address at least one core gap in **nine of ten** countries. Six need both. Japan and South Korea add earning rules, Italy adds scheduling, and the Netherlands has only edge cases in those two categories.

## What has changed since the study

Time already [pro-rates by dated Working patterns](../../external/time/app/lib/pro-rating.ts), supports [days or hours and two Carry-over Tiers](../../external/time/app/lib/policies.ts) and [tracks separate use-by dates](../../external/time/app/lib/carry-overs.ts). The [Netherlands](annual-leave-rules-hard-countries.md#netherlands) illustrates the gain. A 160-hour Allowance for a 40-hour Full-time week scales to 96 hours for a full year at 24 hours a week. Six and 60 months both fit the expiry settings. Which unused hours qualify for each Tier still matters.

The [Leave year](../../external/time/app/lib/leave-year.ts) still starts on a fixed day and month. [entitlementOf](../../external/time/app/lib/balances.ts) starts with the pro-rated Allowance for that year. [Blocks and Windows](../../external/time/app/lib/policies.ts) belong to leave per Arrival.

## Where the eight earning gaps differ

| Policy change                                                       | Countries helped                      | Example to test                                                                                                                                                                                                                                                                                             |
| ------------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Earn by month, with qualifying periods and rounding                 | France, Denmark, Finland, South Korea | [Denmark](https://lifeindenmark.borger.dk/settle-in-denmark/top-25-dictionary) earns 2.08 days per month. [France](https://code.travail.gouv.fr/code-du-travail/l3141-3) uses 2.5 jours ouvrables per month of actual work, capped at 30. Preserve fractions until the applicable rounding point.           |
| Set dates relative to the Worker's Start date                       | Brazil, Japan, South Korea, Austria   | [Japan](https://www.check-roudou.mhlw.go.jp/qa/roudousya/yukyu/q1.html) tests attendance at six months and grants by service and schedule. [Austria](https://www.usp.gv.at/en/themen/mitarbeiter-und-gesundheit/urlaub-und-arbeitszeit/urlaub.html) moves from proportional to full leave after six months. |
| Use a separate earning period to calculate leave for a later period | Belgium, Finland, Brazil              | [Belgium](https://employment.belgium.be/en/themes/international/posting/working-conditions-be-respected-case-posting-belgium/minimum-paid) looks at the previous calendar year's work. [Brazil](annual-leave-rules-hard-countries.md#brazil) uses successive periods tied to the Worker.                    |

Membership follows the [country findings](annual-leave-rules-hard-countries.md#summary), counting core cases only. South Korea spans monthly and annual grants. France needs separate earning and scheduling dates, but a blanket wait until next year would conflict with [article L3141-12](https://code.travail.gouv.fr/code-du-travail/l3141-12), which allows leave from hire subject to scheduling rules.

Six countries in the study need some form of Worker-specific calculation. Keep the inputs distinct. Length of service can be calculated from a Start date, while attendance requires deciding which absences qualify. A single seniority table would cover only part of that group.

## Suggested order

1. Show the amount earned on a date separately from the full-year forecast. Test Denmark and Japan first to exercise both gradual earning and a single grant. Keep today's upfront Allowance as the default.
2. Add annual leave scheduling checks. The [study's timing rules](annual-leave-rules-hard-countries.md#gaps-ranked-by-how-many-countries-need-them) affect France, Brazil, Denmark, Finland, Belgium, Austria and Italy. Four share seasonal windows. Distinguish a minimum continuous stretch from a deadline to use days. A Carry-over expiry alone cannot show whether a Worker took two weeks together.
3. Allow a counting calendar independent of the Working pattern for [Brazil's calendar days](annual-leave-rules-hard-countries.md#brazil) and the six-day conventions in [France](annual-leave-rules-hard-countries.md#france), [Finland](annual-leave-rules-hard-countries.md#finland) and [Austria](annual-leave-rules-hard-countries.md#austria). Test a Monday–Friday Worker taking a full week, including how each calendar treats Saturday and Holidays.
