# Time stores each counted Working day and never recounts a day gone

A day of **Leave** or **Absence** counts by the **Worker**'s **Working days** as they stood while that day was still to come: a **Holiday** added later, a **Closure** removed or a move of **Country** must not change what a day already gone counted. The calendars Time holds are Copies of how things stand now, with no past, so that can't be worked out again later. So Time stores the count: one row per counted day in `time_off_days` (the time off, the date, 0.5 or 1), written for the whole span when time off is entered or its dates change. A **Recount** rewrites only the rows after today, which fixes the days gone without a nightly job. Everything built on the days stays unstored: the **Effective Policy**, **Entitlements** and **Balances** are worked out when read, a Balance as a sum of these rows between the **Leave year**'s dates.

- **Per day, not a total per time off.** Each day counts in the Leave year it falls in, and a **Policy** change can move every Leave year's start, so a total would have to be split again by a calendar Time no longer has.
- **Only counted days have rows.** Time off left counting nothing has none.
- **Time off counted in weeks** has a row of 1 for every calendar day, and no Recount touches it ([0084](./0084-leave-for-an-arrival-counts-in-weeks-of-calendar-days-or-in-working-days.md)).
- **Open Absence.** Absence with no end date grows a day at a time. Its rows run to its last write, and the days since are worked out when read, by the calendar as it stands. Before Time applies any change to a calendar it first writes every open Absence's rows up to today, by the calendar as it was, so the days worked out on read are always ones no change has touched.
- **A correction** to the dates of time off keeps the rows of the days it still covers, counts only the days it newly covers, by the calendar then, and deletes the rows of days it no longer covers.
- **Declined and Cancelled** time off keeps its rows as they were when it closed, never recounted. A Balance sums **Standing** time off only.

## Considered Options

- **Working every count out when read**, storing nothing: a day gone would change whenever a calendar did, and a past Leave year's Balance with it.
- **Keeping dated calendars**, a history of each Working week, Holiday and Closure and of each Worker's Country, Region and Account: far more to store and to hear, in order, for the same answer.
- **A nightly job** that fixes yesterday's count: another scheduled resource, and a missed run fixes nothing.

## Consequences

- `time_app` may delete from `time_off_days`, for a Recount and a correction: an exception to it never deleting.
- Every path that applies a calendar change (a Holiday Country-year, a Working week, a Legal Entity's Closures and Worked Holidays ([0082](./0082-a-workers-working-days-take-their-legal-entitys-closures-and-worked-holidays-not-their-accounts.md)), a Worker's Country, Region or Pay group, a Pay group or Legal Entity Archived or restored, and whether their Holidays are Floating ([0078](./0078-a-policy-makes-a-workers-holidays-fixed-or-floating-and-floating-ones-join-one-types-entitlement.md))) must write open Absence up to today first, then recount the days to come, in one transaction. One that skips the first step lets the change reach days gone.
- That transaction is the receiver's own, the one that applies the Event to Time's Copy, and an `announced` Event that changes a Copy recounts as a `changed` one does. A retried Event is skipped whole by the Copy's `version` check, so a Recount is never half done.
- A day is gone once its date is over in UTC, wherever the Worker is.
- A past Leave year's Balance can still read differently after a Policy change, since the Entitlement isn't stored. Only the days taken are fixed.
