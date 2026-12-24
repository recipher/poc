# Entitlements and Balances are worked out from today's Policy, and nothing is versioned

A **Worker**'s **Entitlement** depends on their **Effective Policy**'s **Allowance** and **Leave year**, their **Start date** and **Leaving date** and their **Adjustments**, and any of those can change. **Time stores none of what follows from them.** The **Effective Policy**, every **Entitlement** and every **Balance** are worked out when read, from the **Policies** and the **Worker** as they stand today, for every **Leave year**, past ones included. A **Policy** has no effective date and no versions: a change applies from the moment it's made. Only the counted days of **Time off** are stored ([0066](./0066-time-stores-each-counted-working-day-and-never-recounts-a-day-gone.md)), and the **Adjustments**.

This keeps a **Policy** to one grid an **Administrator** can read, with nothing to migrate when it changes, and it is safe because nothing carries from one **Leave year** to the next: unused days lapse, so no later figure rests on an earlier year's.

## Considered Options

- **Effective-dated Policies**, each change holding from a date: every edit would need a date, the grid would need a time axis, and a **Worker**'s year could blend two **Allowances**.
- **Freezing an Entitlement when its Leave year starts**, or when it ends: a stored figure to correct by hand whenever a **Policy** was set wrongly, and a job or a first read to write it.
- **Versioning a Policy and pinning Time off to the version it was asked under**: answers "what was the rule then", which nothing in v2 asks.

## Consequences

- A past **Leave year**'s **Balance** can read differently after a **Policy** changes, and after a **Worker** moves **Country** or **Account**, when they get the new **Policy**'s **Allowance** for the whole year. The **History** of the **Policy** says what changed and when.
- A changed **Leave year** start moves every year's boundaries, and each counted day falls in the year it now belongs to. An **Adjustment** is anchored to a date for the same reason.
- Carry-over or accrual, if they come, need a stored figure per **Worker** and **Leave year**, and this decision revisited. Carry-over came: [0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md) fixes a **Leave year** when it ends, and this decision holds within one that hasn't. Accrual came too, and needs no stored figure: [0098](./0098-accrual-is-worked-out-when-read-and-a-carry-over-also-stores-the-waiting-period.md) works it out when read. So do Scheduling rules: [0100](./0100-scheduling-rules-are-worked-out-when-read-and-time-stores-only-the-day-each-day-of-time-off-was-given.md) stores only the day each day of Time off was given.
- Parental leave counted per **Arrival** crosses Leave years too, so an Arrival stores each Type's setting ([0083](./0083-an-arrival-fixes-each-types-per-arrival-setting-on-its-first-time-off.md)).
- Leave counted per **Occasion** or per **Rolling period** crosses Leave years too: an Occasion stores its setting, and a Rolling period follows this decision ([0103](./0103-an-occasion-fixes-its-setting-when-made-and-a-rolling-period-stores-nothing.md)).
