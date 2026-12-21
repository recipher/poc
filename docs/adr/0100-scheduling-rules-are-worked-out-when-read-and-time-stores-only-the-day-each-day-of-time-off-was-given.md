# Scheduling rules are worked out when read, and Time stores only the day each day of Time off was given

[0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md) works every **Entitlement** and **Balance** out when read, [0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md) stores only the figures that cross a **Leave year**'s end, and [0098](./0098-accrual-is-worked-out-when-read-and-a-carry-over-also-stores-the-waiting-period.md) keeps **Accrual** to the same rule. **Scheduling rules** are shown, never refused ([0099](./0099-scheduling-rules-are-shown-never-refused-and-notice-runs-from-when-the-days-were-given.md)), and no figure follows from one, but notice needs a fact nothing stored holds today: the day each day of **Time off** was given. A change of dates rewrites a piece of Time off in place, so only its **History** remembers which days a change added. **So every Limit and Requirement is worked out when read from Standing Time off and today's Effective Policy, open and closed Leave years alike, and Time stores one new fact: for each day a piece of Time off covers, the day it was given.**

## How it works

- **In an open Leave year** a **Policy** edit applies as if it had always held, as an **Allowance** edit does. Raising notice from 1 month to 3 can leave Time off already booked breaking it, which reads as agreed where that Time off is **Approved**, as a **Limit** has it. A **Worker** who moves **Country** or **Account** is judged by the new Policy's rules for the whole open year.
- **A closed Leave year stores nothing about scheduling.** Its Limits and Requirements, met or unmet, are worked out from today's Policy, and its **Carry-over** holds no Scheduling rule, as no figure carried rests on one. So Denmark's **Season**, closing on 30 September after its ferieår was fixed on 1 September, needs nothing new: it is not yet met until it closes, then met or unmet.
- **The day given is Time's today**, the UTC date, or `TIME_TODAY` on a dev server, on the write that asks for or records the Time off, never its `created_at`, which a fixed today can disagree with. Days a change of dates adds take the day of the change; days it still covers keep theirs. A **Recount** never changes it: a day it newly counts was already inside the piece and keeps the day that part of it was given. Approving or Declining gives nothing: a request's days were given when the **Worker** asked.
- **Notice is judged per group** of days given on the same day: from that day to the group's first day, a calendar day whether a **Working day** or not. A group given on or after its first day isn't judged.
- **Stored for all Time off**, whatever its **Type**: no write needs to know whether a notice Limit could reach it, and a Type given one later already has its days.
- **Time off from before this ships** is backfilled with the UTC date of its `created_at` for every day it covers.

Whether the day given is held per counted day or per run of dates is for the build; it covers every day of the piece's span, counted or not.

## Considered Options

- **Working the day given out from History**: the Edited Changes hold each change's dates before and after, so it could be replayed. But History records what was done; nothing is worked out from it ([0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md)), and notice would then rest on every Change a piece ever had.
- **The piece's `created_at` alone**: it misses the days a change adds, so an Approver moving leave two weeks earlier wouldn't show ([0099](./0099-scheduling-rules-are-shown-never-refused-and-notice-runs-from-when-the-days-were-given.md) rejects it).
- **Storing each Limit's and Requirement's result**: a figure to fix again whenever Time off, a Policy or a Worker changes, for an answer nothing else depends on.
- **Storing the Scheduling rules on the Carry-over**, so a closed year keeps the rules it ended under: it would keep a closed year's results steady, but no figure rests on them, and 0073 stores only what a carried figure needs.
- **Showing results only for the open year and Seasons not yet closed**: no one could look back and see whether last summer's 3 weeks were taken.
- **Notice to the first Working day**: lets a piece asked for on Friday from Saturday pass as given a weekend earlier, and makes notice depend on the Worker's calendar; the statutes count to when the leave begins.

## Consequences

- A past Leave year's Scheduling rules can read differently after a Policy edit or a move of Country or Account, and a Requirement added today can show past years unmet. The Policy's History says what changed and when.
- Time off changed before this ships reads as wholly given when it was first asked for or recorded, so its added days get more notice than they had: a Limit is never shown broken that wasn't.
- A rule that would give or take days for how leave was booked, as France's fractionnement does, would be the first scheduling figure to cross a Leave year's end, and would need storing on the Carry-over and this decision revisited.
