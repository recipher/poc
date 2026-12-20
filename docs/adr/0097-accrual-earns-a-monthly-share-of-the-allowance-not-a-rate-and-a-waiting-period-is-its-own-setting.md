# Accrual earns a monthly share of the Allowance, not a rate, and a Waiting period is its own setting

An Entitlement has been the Worker's from the start of the Leave year ([0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md)). Denmark earns leave month by month, and Japan grants nothing until six months after the Start date. **So a Policy may set Accrual for a Type counted per Leave year. Accrual earns the Allowance part of the Entitlement (cut down and pro-rated, as now) in twelve equal shares, one at the end of each month of the Leave year. A month employed only in part earns its share cut down by calendar days. The rule has no amount of its own and no rounding. A Waiting period is a separate setting, in months, weeks or days from the Start date, and works with or without Accrual.** The research is in `docs/research/accrual-in-leave-products.md` and `docs/research/accrual-statutes-denmark-japan.md` on their `research/` branches.

## How it works

- **The rule** is a choice of frequency, which for now is monthly or none (upfront). It is a Type setting, layered Default/Country/Account like any other. A year's total is always the upfront Entitlement, so Accrual changes when leave is earned, not how much.
- **Months are the Leave year's**, counted from its start day. They are calendar months whenever the year starts on the 1st.
- **Only the Allowance part accrues.** Carry-over, Floating Holidays and Adjustments are the Worker's whole when they come.
- **Fractions are kept.** Only the display rounds, to two decimal places. An Entitlement or Balance under Accrual may therefore hold amounts that aren't half-day steps, as an Allowance must be.
- **A Waiting period** runs once, from the Start date, in one of two variants. In the first, nothing is earned until it ends, so the Entitlement is cut down from the day after it ends. In the second, leave is earned from the Start date but only becomes the Worker's when the period ends. Under the second, what was earned in a Leave year that has already ended goes into that year's Carry-over, which is fixed again by [0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md)'s rule. Leave that is earned but not yet usable isn't a variant: it is a question of taking leave before it's earned.

## The test cases

- **A generic monthly accrual** is Accrual, monthly: Allowance ÷ 12.
- **Denmark** is Accrual, monthly, on a Country Policy Allowance of 25 days. That is 2.083 a month, at or above the statute's 2.08 in every full month, and 25 a year against its 24.96. A month employed in part earns slightly less than the statute's 0.07 a calendar day: 16 days of a 31-day month earn about 1.08 against 1.12. An Adjustment puts that right.
- **Japan** is upfront, with a 6-month Waiting period of the second variant. Its first grant is cut down to the part of the Leave year employed, as any Entitlement is. A whole grant on each Worker's own date waits on Leave years tied to each Worker.

## Considered Options

- **A fixed amount per period**, such as Denmark's 2.08: it would put a second source of the year's total beside the Allowance, and the two could disagree. Denmark is met by an Allowance of 25, which is lawful because it is more generous than the statute.
- **A per-day rate for part months**, to meet Denmark's 0.07 exactly: a third figure for a gap of hundredths of a day.
- **A rounding setting**: no product researched rounds each month's posting, and Denmark has no statutory rounding.
- **The Waiting period inside the Accrual rule**: it applies to upfront Types too, and Japan needs it without Accrual.
- **Weekly, per pay period or per hour worked**: Time has no pay periods, and hours worked would tie Entitlements to the Timesheet. The rule's frequency can gain these later.
