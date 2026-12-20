# Accrual is worked out when read, and a Carry-over also stores the Waiting period

[0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md) works every **Entitlement** and **Balance** out when read and expected that accrual, if it came, would need a stored figure per **Worker** and **Leave year**. [0097](./0097-accrual-earns-a-monthly-share-of-the-allowance-not-a-rate-and-a-waiting-period-is-its-own-setting.md) made **Accrual** a monthly share of the **Allowance**, with no amount of its own, so what a **Worker** has earned by a day follows from their **Effective Policy**, the **Leave year**'s months and their **Start date** and **Leaving date** alone. **So nothing is stored for Accrual: what's earned by a day is worked out when read, and 0069 holds within an open Leave year as written. The one figure a closed year now also depends on, its Waiting period, is stored on its Carry-over beside the Allowance and rule.**

## How it works

- **In an open Leave year** a **Policy** edit applies to the whole year as if it had always held, as an **Allowance** edit does today. That covers turning **Accrual** on or off, a changed **Allowance** and a changed **Waiting period**. Raising an Allowance from 25 to 30 in July makes every month's share 2.5, the months gone included. Turning Accrual on in September can leave Time off already taken beyond what was earned. That Time off isn't flagged again, because the warning shows only at booking and deciding. Turning it off makes the whole **Entitlement** the Worker's at once. A **Worker** who moves **Country** or **Account** onto a Policy with Accrual has it for the whole open year, as they have the new Allowance. There is no proration across the change and no effective date. The Policy's **History** says what changed and when.
- **A closed Leave year counts as wholly earned.** By its end Accrual has earned the whole Entitlement, so its totals are the upfront ones. Time off recorded or changed in a closed year never gets the warning for leave taken before it's earned, so the **Carry-over** needn't store whether the Type accrued.
- **A Carry-over stores the Waiting period** (length, unit and variant) of the Worker's Effective Policy on the day it's made, beside the Allowance and carry-over rule ([0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md)). In the first variant a Waiting period cuts the year's Entitlement down, and fixing the Carry-over again after a **Start date** or **Leaving date** changes uses the stored one, never today's Policy.
- **The second variant needs no new trigger.** When a Leave year ends inside a Waiting period of the second variant, the year's Balance already holds what was earned from the Start date, so the Carry-over made then takes it as part of what's left, under the **Tiers**' caps like any other days. It isn't fixed again when the period ends. Time off that uses it before then gets the warning, as within the period. A Start date 1 October, a 6-month period and a calendar Leave year earn 2.5 of 10 by 31 December, carried on 1 January within the cap, and the Worker can use them from 1 April without the warning.

## Considered Options

- **A ledger of monthly postings**, one per Worker, Type and month: a job to post each month's end, postings to correct whenever a Policy, Start date or Leaving date changed, and a backfill when Accrual is turned on. It answers "what had they earned by then, under the rules of the time", which nothing asks.
- **A stored figure per Worker and Leave year**, as 0069 expected: the same corrections for less, since the year's total is the upfront Entitlement anyway.
- **Prorating a mid-year Policy change**, upfront before and Accrual after: it needs the effective dates 0069 rejected, and a Worker's year would blend two rules.
- **Storing the Accrual rule on the Carry-over** too: it would change only the warning on past days in a closed year, where it no longer helps anyone decide.
- **Fixing the Carry-over again when a second-variant Waiting period ends**: a new cause in 0073's closed list for no new figure, since the days are already in what was left.

## Consequences

- What a Worker has earned by a day can go down after a Policy edit, and Time off already taken can then lie beyond it without a warning.
- A Carry-over made before this ships has no Waiting period. It is fixed again as if it had none.
