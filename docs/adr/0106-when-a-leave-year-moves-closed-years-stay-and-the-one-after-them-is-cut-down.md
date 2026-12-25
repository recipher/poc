# When a Leave year moves, closed years stay and the one after them is cut down

A **Worker**'s **Leave year** moves when their **Policy** changes when it starts, or when they move to a **Country** or **Account** whose Policy starts it elsewhere. [0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md) leaves closed years as they are and [0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md) redraws the rest, so a redrawn year can overlap a closed one: its days count twice, and the daily job makes a second **Carry-over** beside the first. **So the redrawn year that overlaps the last closed one counts only from the day after it, its Allowance cut down to match, as a joiner's is. What's left of it carries into the next in full.** No day counts twice or is missed, and nobody loses days by the change.

## How it works

- **One rule for every move**: between a fixed day and month and the **Start date** ([0104](./0104-a-workers-own-leave-year-is-twelve-months-worked-out-from-their-start-date.md)), to another offset or another day and month, and by a change of Country or Account. A corrected Start date redraws closed years instead, as 0104 has it.
- **The last Carry-over says where the closed years end**, so nothing records the old setting. A Worker with no closed year has nothing to overlap, and is worked out afresh. A Leave year that ended before a Worker started isn't closed for them, unless an Adjustment was made for it.
- **The first day it counts from is treated as a Start date partway through a year is**, for pro-rating, **Accrual**, **Floating Holidays** and **Steps**. A **Waiting period** still runs from the Worker's own Start date.
- **All of its unused share carries**, whatever the Policy's **Tiers** say, and may be used until the last day of the next Leave year. A deficit always carries. Days carried into it keep their own use-by dates.
- **Its Requirements are a joiner's too.** One with a **Season** applies only if the Season opens in the days the year counts, so each belongs to one Leave year and none is missed. One without has its length cut to the year's share, however short: "2 weeks in one go" over 59 days is 1.5 days.
- **An Adjustment stays on its date.** A closed year takes none, so one made for an open year falls in the cut-down year or a later one.
- **The daily job closes it** like any other. If it's already over when the change is saved, the next run does. As a cut-down year can be short, a run closes every Leave year that has ended since the Worker's last Carry-over, oldest first, not only the latest, so a job that kept failing for them loses no days. A Worker with no Carry-over has only their last ended year closed. Changing back before then leaves no trace; after, the short year stays closed and the next is cut down in its turn.
- **It fills exactly the space between its neighbours.** When a corrected Start date moves the years on one side of it, its days and its share are worked out again. If no days are left it goes, with any Carry-over it has. If days are left between two closed years that met, they're closed as a cut-down year of their own.
- **Two Leave years may start in the same calendar year**, the closed one and the cut-down one. `/my-time-off/:year` shows every one it names, in date order, each with its own dates and **Balance**.
- **The Administrator is told before saving** how many Workers' Leave years will move and, in words, what happens to them, without figures for each.
- **Nobody is notified.** The Policy's **History** shows the change, and the Worker's **Entitlement** says why the year is cut down.

For example, a Worker who started on 1 March 2025 has 25 days on a Leave year from 1 January. 2026 has closed when, in June 2027, their Policy changes to the Start date. The year from 1 March 2026 counts only from 1 January to 28 February 2027: 59 of 365 days, 4.04, rounded up to 4.5. All 25 of the next are theirs from 1 March 2027, with whatever is left of the 4.5, or less what they took beyond it.

## Considered Options

- **Leaving the overlap to Adjustments**, as 0073 did: every Worker with a closed year needs one, each a different amount.
- **Redrawing the closed years too**, as a corrected Start date does: every year stays whole, but one Policy edit would rewrite the closed years of every Worker on it, and leave taken late in one year and early in the next could fall in a single one.
- **Starting the new setting when the open year ends**: the Policy would have to keep the old one beside it, which 0069 rejects, and the first new year would still overlap or leave a gap.
- **Joining the cut-down year to the next**: no two would share a name, but one could last almost two years.
- **Carrying by the Policy's own Tiers**: a cap of 5 days cut to two months keeps less than 1 of the 4.5, and a short expiry may have passed before the change was made.
- **No Requirements in a cut-down year**: it would avoid odd lengths, but one can last ten months, and a whole summer would go unasked for.
- **Showing each Worker's figures before saving**: every Balance worked out twice while a dialog is open.

## Consequences

- A Leave year can no longer be worked out from the Policy and the Start date alone: the Worker's last closed year may cut it down.
- Carrying in full is generous where the cut-down year is long. From 1 March to a fixed 1 January, it's ten months.
- A Leave year before the first closed one is still drawn by today's Policy, and may overlap it on screen. It brings nothing forward.
- It also mends what a moved day and month does today, so it is worth building even without Leave years from the Start date.
