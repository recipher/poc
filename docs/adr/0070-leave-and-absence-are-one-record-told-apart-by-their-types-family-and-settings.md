# Leave and Absence are one record, told apart by their Type's Family and settings

**Leave** is asked for before it's taken and decided by an **Approver**; **Absence** is reported during or after it and decided by nobody. They look like two records. **Time keeps one, Time off**, in one table with one set of states, one form, one calendar and one **History**. What differs is held by the **Type**: its **Family**, and the settings a **Policy** gives it (whether it needs approval in advance, how far it may be backdated, whether it counts against an **Entitlement**). **Recorded** is the state of Time off whose Type needs no approval, and an end date may be left off only there.

The differences are settings, not kinds: some **Countries** count sickness against an **Entitlement**, some Leave needs no approval, and an **Approver** records either for a **Worker**. Two records would have fixed one answer to each in the schema, and would have needed the no-overlap rule ([0067](./0067-no-overlap-is-kept-by-an-exclusion-constraint-and-open-absence-by-a-per-worker-lock.md)), counting ([0066](./0066-time-stores-each-counted-working-day-and-never-recounts-a-day-gone.md)) and **Balances** to work across both.

## Considered Options

- **Two records, Leave requests and Absences**, each with its own states and screens: simpler states for each, but overlap, counting, Balances, the calendar and **Events** would all span two tables, and a Type could never move a setting across the line.

## Consequences

- A **Family** is fixed for a **Type**, and decides only a new Type's starting settings, never who sees it: a **Worker**'s Time off, of either Family, is seen by them and their **Approvers** alone. Should other **Workers** ever be shown it, on a shared calendar say, they see only that someone is away, never the Type, as a Type can give away a pregnancy or an illness.
- A Type counted per **Arrival**, of either Family, has no approval or backdating setting: it always needs approval, as whether a **Worker** qualifies is the **Approver**'s to judge, and may be backdated as far as its **Window** goes, as a child may come before the Worker has asked.
- Rules that hold for one kind are written against a setting or a state, never against the Family: "no end date" is for Types that need no approval, not for Absence.
