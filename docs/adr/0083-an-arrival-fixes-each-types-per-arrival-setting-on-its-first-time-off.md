# An Arrival fixes each Type's per-Arrival setting on its first Time off

[0069](./0069-entitlements-and-balances-are-worked-out-from-todays-policy-and-nothing-is-versioned.md) works Entitlements out from today's **Policy**, safe only because nothing crosses a **Leave year**'s end; [0073](./0073-a-leave-year-is-fixed-when-it-ends-its-carry-over-stores-the-allowance-and-rule-it-was-made-by.md) stores what does. Parental leave counted per **Arrival** crosses Leave years by design, for months or years. **So an Arrival stores, for each Type counted per Arrival, that Type's whole per-Arrival setting from the Worker's Effective Policy on the day the first Time off of that Type is asked for or recorded against it.** From then on its days and window are worked out from the stored setting: a change to the Arrival's dates or number of children reworks them by it, and nothing else reaches it, not a Policy edit, a move of Country or Account, nor that first Time off being Declined or Cancelled. Until then, what's shown for the Type reads from today's Policy. An **Adjustment** to the Arrival puts a wrong setting right for a Worker: it adds or takes away days, makes the **Window** close later, or both.

## Considered Options

- **Working it out from today's Policy**, as 0069 does: an Administrator's edit, a statutory increase for births after a date say, would reach back into leave already part taken, and could take days away a Worker had planned around.
- **Fixing it when the Arrival is made**, for every per-Arrival Type at once: it would freeze Types the Worker never asks for, by a Policy that may have changed by the time they do.
- **Fixing it by the Arrival's date**: what the law usually does, but Policies aren't effective-dated (0069), so Time can't know the setting on a past or future date. The first Time off is the nearest moment Time can fix it at.

## Consequences

- Two Types of one Arrival may be fixed by Policies of different days.
- The Window refuses days outside it, so without a way to extend it a wrong or outdated close would have no remedy but cancelling all the leave and asking again against a new Arrival. The Adjustment adds weeks and days to the close, not a new last day, so it moves with the date the close counts from. It never brings the close before the stored setting's.
- A Window closes from the actual date, the expected one until it's in, and opens from the earlier of the two. The leave starts before anyone knows the child will be late, often on the first day the law allows, so counting the opening from a late birth would put days rightly taken outside it. A Window that opens on the date itself still opens on the actual one, as its leave is for after the child comes. The rule is Time's, not a setting an Arrival fixes, so it reaches every Arrival there is.
- Nothing makes a Window open earlier: a wrong opening shows before any leave is taken, when cancelling and asking against a new Arrival costs little.
- A statutory change applies to an Arrival only if the Policy changed before that Type's first Time off against it; otherwise an Adjustment.
- The stored setting is written once and never changed, so it has no Change of its own. The Arrival's **History** holds its kind, dates and number of children, an actual date taken away included.
- An Arrival is never in an Event, not even by its id on a Time off's: nothing outside Time needs it, and it would show which leave is for the same child. So a change to one notifies nobody; the **Worker** sees it on its card and in its History.
- Nobody is reminded to put in the actual date. After a stillbirth, or a placement that fell through, Time holds no outcome and would be asking about a child who didn't come; without the date, the **Window** runs from the expected one.
- An **Occasion** fixes its setting in much the same way, except that changing its **Case** fixes it afresh ([0103](./0103-an-occasion-fixes-its-setting-when-made-and-a-rolling-period-stores-nothing.md)).
