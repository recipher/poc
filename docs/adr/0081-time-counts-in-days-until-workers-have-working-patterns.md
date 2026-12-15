# Time counts in days until Workers have working patterns

Time counts **Time off**, **Allowances**, **Carry-overs**, **Adjustments** and **Balances** in whole and half days in every **Country**, the Netherlands included, and shows them only in days. Hours come only together with a per-**Worker** working pattern, never before. Without a pattern every **Working day** a **Worker** has is the same length, so hours would be days times a constant, and the Dutch statutory minimum, four times the contracted weekly hours, is four times the days a week worked. Counting days loses nothing until a **Worker**'s days differ in length, and the model can't describe such a **Worker** yet.

## Considered Options

- **Hours now, for every Country or by a unit on each Policy**: `time_off_days`, the **Allowance**, **Carry-over** and **Adjustment** columns, the half-day check on them, the **Half day** itself and the no-overlap constraint on half-day slots ([0067](./0067-no-overlap-is-kept-by-an-exclusion-constraint-and-open-absence-by-a-per-worker-lock.md)) would all change, to give figures no more right than days until the length of each day is known.
- **Days kept, hours shown** as days times a figure per Worker or Country: a constant we'd have to invent, giving figures that look exact and are wrong for part-timers.

## Consequences

- Working patterns, when they come, bring hours with them. Amounts in days don't convert to hours by a fixed rule, so the change rewrites every stored count, **Allowance**, **Carry-over** and **Adjustment**, expanding and contracting across deploys ([0012](./0012-migrations-run-on-deploy-and-stay-backwards-compatible.md)).
- Leave for an **Arrival** may count in weeks of calendar days instead ([0084](./0084-leave-for-an-arrival-counts-in-weeks-of-calendar-days-or-in-working-days.md)), which need no working pattern.
- Leave that grows with time worked, as Dutch leave does through the year and some countries' sick leave does by the hour, is not an **Entitlement** as Time has it, and is decided apart from this.
- Still open for the Netherlands, and unrelated to the unit: statutory days lapse six months after the year they were earned in, extra-statutory days five years after, so a Dutch **Balance** for one **Type** needs two **Carry-overs** with different expiries, and an order in which they're used. A **Carry-over** today is one amount with one expiry.
