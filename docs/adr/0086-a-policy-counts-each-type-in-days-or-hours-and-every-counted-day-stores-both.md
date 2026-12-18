# A Policy counts each Type in days or hours, and every counted day stores both

Time v5 gives a **Worker** a **Working pattern**: a cycle of one to four weeks, each day with a length, in force from a date. Once days can differ in length, counting only days is unfair to some Workers. A 4h day off costs as much as a 10h one, and some Countries count leave in hours (the Netherlands, and the UK for days of differing lengths).

**So the Policy sets each Type's unit, days or hours (or weeks for a Type counted per Arrival, [0084](./0084-leave-for-an-arrival-counts-in-weeks-of-calendar-days-or-in-working-days.md)), inherited down its layers like its other settings, with days the default.**

- **Cost of a day**: in days, a **Working day** costs 1 however long it is. In hours, it costs its length on that date. A **Half day** costs half, the morning taking any odd minute. **Half days** stay the only part of a day ([0067](./0067-no-overlap-is-kept-by-an-exclusion-constraint-and-open-absence-by-a-per-worker-lock.md) is unchanged).
- **Both figures stored**: every counted day stores both its day count and its minutes, fixed when counted ([0066](./0066-time-stores-each-counted-working-day-and-never-recounts-a-day-gone.md)). A **Balance** sums the figure in its **Type**'s unit, so Time off never converts.
- **Adjustments and Carry-overs**: each **Adjustment**, **Carry-over** and part of its **Protected days** keeps the unit it was made or fixed in. A Balance in the other unit converts it at the Worker's **average working day** on the amount's own date, rounding up: to a half day in days, to a minute in hours.
- **A unit differing from the layers above**: a Policy that counts a Type differently from the layers above must state its own **Allowance** and Carry-over cap. It never inherits an amount in a unit it doesn't use.
- **Hours as minutes**: hours are held to the minute and stored as whole minutes, beside the day columns, never in them. A column never changes its meaning.
- **Working patterns are Time's own**: the Worker's **Approvers** set them in Time. No other App holds a Copy. Time announces a change only so the Worker can be told.

## Considered Options

- **Days only until Workers have Working patterns**: the decision this one replaces. It counted everything in whole and half days and put hours off until a Worker's days could differ in length. Working patterns end that wait.
- **One unit per Type in every Country**: Germany counts annual leave in days, the Netherlands in hours, so a Type would need a different unit in each.
- **The unit decided by the Worker's pattern**, days where their days are alike and hours otherwise: a Balance would switch units when a pattern changed, and every Allowance would need both figures.
- **Storing hours only and deriving days**: a day's count of 1 or 0.5 doesn't follow from its minutes once lengths differ.
- **Working patterns in the Worker App**, beside the Start date and Leaving date, reaching Time through a Copy: a field no other App reads would enter the External App contract ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)).

## Consequences

- One Worker may have Types in different units, for example Annual leave in hours and Sickness in days.
- A Policy changing a Type's unit moves Balances at once: Time off already counted holds both figures, and Adjustments and Carry-overs convert.
- Allowances are pro-rated by the Working pattern against the Policy's **full-time week**, worked out live ([0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md)).
- _Superseded by [0088](./0088-a-carry-over-rule-has-one-or-two-tiers-each-capped-pro-rata-and-kept-up-to-five-years.md): one Type's carry-over rule has up to two **Tiers**, so the Dutch statutory and extra days carry in one Carry-over with their own caps and expiries. Kept as written:_ Still open for the Netherlands, and unrelated to the unit: statutory days lapse six months after the year they were earned in, extra-statutory days five years after. So a Dutch Balance for one Type needs two Carry-overs with different expiries.
