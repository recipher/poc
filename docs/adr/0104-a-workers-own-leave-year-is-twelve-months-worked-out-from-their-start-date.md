# A Worker's own Leave year is always twelve months, worked out from their Start date

A **Leave year** starts on a day and month the **Policy** sets, the same for every **Worker** on it. Japan, Austria and South Korea run it from each Worker's own hire date, Japan's six months after it. **So a Policy may instead start each Worker's Leave year on their Start date, or up to eleven whole months after it. Every one is a full twelve months, the one holding the Start date included, so with an offset that one begins before the Worker did. Each is worked out from the Start date itself, never from the year before.** The research is in `docs/research/length-of-service-and-anniversary-years.md` and `docs/research/length-of-service-in-leave-products.md`, on the branches `research/length-of-service-statutes` and `research/length-of-service-in-leave-products`.

## How it works

- **One setting**, a fixed day and month or the Start date plus 0 to 11 months, taken whole from the nearest Policy that sets it, as the Leave year is today. An **Account Policy** may have a fixed year under a **Country Policy** that goes by the Start date.
- **The first year is cut down, not cut short.** With an offset of 6 months, a Worker who starts on 1 April 2026 has Leave years from 1 October 2025 and 1 October 2026. Their **Entitlement** in the first is cut down to the part they're employed, as a joiner's on a fixed year is.
- **A month without the date** starts the year on its last day. A Start date of 29 February 2028 gives years from 28 February 2029, 2030 and 2031, and 29 February 2032; one of 31 August 2026 with 6 months gives 28 February 2027, then 29 February 2028. A **Waiting period** ends by the same rule, so one of the same length ends the day before a Leave year starts.
- **A year may run a day over twelve months** from its own first day, as 28 February 2031 to 28 February 2032 does. **Accrual**'s twelfth month runs to the Leave year's last day, so no day falls outside its months.
- **Days carried for whole years last to a Leave year's end.** Carried on a 28 February that starts a Leave year only because that year has no 29th, days to use within 12, 24 or 36 months last to the last day of the Leave year that many years on, **Protected days** and a second **Tier** too: 12 months from 28 February 2027 end on 28 February 2028, not the 27th. The day they were carried can't say so by itself, as for a Start date of 28 February the 27th is right, so it comes from the Start date and the offset, as the Leave years do. Months that aren't whole years count from the day itself. A **Carry-over** stored with the earlier date keeps it until it's fixed again with a change, or redrawn; then its extensions, reminders and days move with it, on in each Carry-over they passed into.
- **The offset and a Waiting period are independent.** The offset is the whole Policy's and a Waiting period is one **Type**'s. Where they differ, the **Administrator** is shown a note, never refused.
- **Earlier service doesn't move it.** A Worker's **Service date**, the day their **Length of service** counts from where that is before their Start date, changes neither their Leave years nor a Waiting period. Austria's Supreme Court says the same of its leave year (RS0077291).
- **Japan** is an offset of 6 months and a 6-month Waiting period in which nothing is earned until it ends: nothing in the first part year, then the whole Allowance on the day the next begins. This replaces the second variant [0097](./0097-accrual-earns-a-monthly-share-of-the-allowance-not-a-rate-and-a-waiting-period-is-its-own-setting.md) gave it, which would earn 5.5 days of 10 in the part year and could carry them over on top of the first grant.

## Requirements and Seasons

- **A Season stays whole, in the Leave year it opens in**, as [0100](./0100-scheduling-rules-are-worked-out-when-read-and-time-stores-only-the-day-each-day-of-time-off-was-given.md) has Denmark's. With France's 2 weeks between 1 May and 31 October, a Worker who starts on 1 June 2026 meets their first year's in summer 2027, though most of those days count in their second. Summer 2026 asks nothing of them, and every later summer is asked for once.
- **A Waiting period in which nothing is earned cuts a Requirement down**, as it does the **Allowance**: the Worker counts as employed from the day after it, for the Requirement's length and for whether it applies. Japan's first part year therefore has none. One credited when it ends changes nothing. This holds on a fixed Leave year too.
- **A Season starting on 28 February** opens on the day the Leave year starts, for a Worker whose years start on the last day of February. Otherwise the year from 28 February 2031 would hold two openings and the next none.

## When a Start date is corrected

- **Every Leave year worked out from it moves, the closed ones too.** A **Carry-over** also stores what its year started on, the offset or a fixed day and month. One whose year ran from the Start date gets new first and last days and a new anchor, then is fixed again by what it stored, oldest first and on down the chain. No day falls in two of those years, or in none. One that closed on a fixed day and month keeps its dates, and a year cut down where the two meet stretches or shrinks to fit ([0106](./0106-when-a-leave-year-moves-closed-years-stay-and-the-one-after-them-is-cut-down.md)).
- **One rule for any size of correction.** Each closed year becomes the redrawn one that shares most of its days, the earlier of two that share as many. A few days nudge every year along; exactly a year leaves their dates as they were, and changes only which of them the Worker was employed in.
- **An Adjustment made for a Leave year moves with it**, its amount, reason and **Author** unchanged. One made on a date of its own stays there.
- **A closed year that hasn't ended once redrawn is open again.** Its Carry-over is removed, any extension of its days with it, and the daily job makes a new one when the year ends, by the **Policy** of that day. An open year that has now ended is closed by the job's next run.
- **Use-by dates move with the anchor**, any extension kept on top, and the **Lapse** follows. A **Worker** already reminded is reminded again where the new date is still to come, as when one is extended.
- **Years added before the first closed one** have no Carry-over and bring nothing forward, as those before go-live don't.
- **Nobody is notified.** The Worker's **History** shows the Start date, and each Carry-over's shows its dates and days before and after, or that it was removed, by System, as "Start date changed". The Start date's hint in the Worker App says, for a Worker already there, that changing it may also change their Leave years and Balances in Time.

For example, a Start date of 15 March 2025 is corrected to 1 March in June 2026, with 5 days carried. The closed year becomes 1 March 2025 to 28 February 2026, and its one Carry-over is anchored on 1 March 2026. Leave from 1 to 14 March 2026 now counts in the open year alone.

## Considered Options

- **A short first year**, from the Start date to the day before the first offset date: it and the next would start in the same calendar year, which is how a Leave year is named and addressed (`/my-time-off/:year`), and it would be the only Leave year that isn't twelve months.
- **Starting on the 1st of the next month** where a month has no such date, as the civil codes of Japan and South Korea are read to. The month's last day comes a day earlier, never later, and Japan allows a grant to come early. Following the codes would mean changing how a Waiting period ends too, or a matching pair would be a day apart.
- **Splitting a Season between the Leave years it crosses**: neither part may be long enough for the **Block**, and one summer would be judged twice.
- **Giving a Season to the Leave year holding most of it**: a few days' difference in Start date would move it, and it would change Denmark's.
- **Working each year out from the one before**: one short month would move every later year for good.
- **Tying the Waiting period to the offset**: a shorter, longer or missing Waiting period each gives a result an employer may mean.
- **Starting it from the Service date**: a length of service would then always be reached as a Leave year starts, but the Leave year would no longer be the Worker's own from the day they joined, and Austria's rule would be broken.
- **Running a Waiting period from the Service date**: right for a Worker whose contract carried over from another employer, but wrong for one only credited with earlier service, whose wait would end early. An **Adjustment** gives the first their days, as a Waiting period doesn't hold it back.
- **Leaving closed years their old dates**, as [0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md) does when a Policy's Leave year moves: a closed year finds its Carry-over by its exact dates, so the job would make a second beside the first, and both would count. Stopping the second still leaves some days in two years or in none, for a mistyped date.
- **Redrawing only for a large correction**: a few days is the commonest, and does the same harm.
- **Keeping the Carry-over of a year open again**: it would be open by its dates, but closed to Policy edits and Adjustments.
- **Showing what a correction will do before it's saved**: the Worker App would have to ask Time while its form is open, a link neither has today.
- **A date set by hand for one Worker**: a second source for what the Start date already says, to keep in step with it.

## Consequences

- A Leave year can no longer be read from the Policy alone: everything that works one out needs the Worker's Start date.
- With an offset, the first Leave year may be named by a calendar year before the Worker joined.
- Correcting a Start date moves every Leave year worked out from it, and can change days carried, use-by dates and Lapses after the Worker has seen them.
- Workers on one Policy are in different Leave years on the same day.
- A Requirement's reminder is sent once per Leave year, known by its first day, so one whose year moves may be sent again if it's still not booked and still due.
