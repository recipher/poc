# Leave for an Arrival counts in weeks of calendar days, or in Working days

Time counts in **Working days** everywhere ([0066](./0066-time-stores-each-counted-working-day-and-never-recounts-a-day-gone.md), [0086](./0086-a-policy-counts-each-type-in-days-or-hours-and-every-counted-day-stores-both.md)), but most parental leave is set in weeks that run through weekends and **Holidays**: 52 weeks' maternity leave is 52 weeks for everyone, however many days a week they work. Some isn't: Sweden's 10 days around a birth are days off work. **So a Policy's per-Arrival setting says which unit a Type counts in: weeks, where every calendar day counts and seven make a week, or Working days, as now.** The **Arrival** fixes the unit with the rest of the setting ([0083](./0083-an-arrival-fixes-each-types-per-arrival-setting-on-its-first-time-off.md)), so it never changes partway. **Types** counted per **Leave year** stay in Working days.

Leave counted in weeks has one `time_off_days` row of 1 for every day from its first to its last. It has no **Half days**, and it may cover days that are none of them Working days. It counts exactly the days it covers, shown as weeks and days, and is never rounded up to a whole week.

## Considered Options

- **Calendar days for every per-Arrival Type**: one unit, but ten days off work taken as two weeks would count 12 or 14.
- **Working days for every per-Arrival Type**: no new counting, but 52 weeks would be a different number for each Working week and each year's Holidays, and a Holiday added later would give days back.
- **Rounding each piece up to whole weeks**, as UK law counts paternity leave: it can't be stored a day at a time, and is wrong for maternity leave ended early. The form asks for a number of weeks and fills in the last day instead.

## Consequences

- No **Recount** touches leave counted in weeks: no Holiday, **Closure**, **Working week** or move of **Country** changes it.
- `time_off_days` holds two units. Anything that sums its rows must know which, from the Time off's Arrival, and must never add the two together.
- Time off keeps the way it was entered when a Policy changes how its Type counts. With an Arrival, it counts against that Arrival only; without one, it never counts against an Arrival.
- **Fixed Holidays** that fall inside leave counted in weeks are used up by it, and Time gives none back by itself.
- A week is seven calendar days whatever the **Worker**'s working pattern, so leave taken Monday to Friday leaves two days of each week over.
- A Time off's Event says which unit its days are in, and one without it is in Working days, so a year's leave is told to an **Approver** as 52 weeks, not 364 days.
