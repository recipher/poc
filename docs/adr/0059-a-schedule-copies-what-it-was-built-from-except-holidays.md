# A Schedule copies what it was built from, except Holidays

A **Schedule** must never move once made, though the **Pay group**, its **Parties** and the **Working weeks** go on changing, and an Administrator needs to see what a replacing **Draft** changed. **So a Schedule keeps what it was built from**: its **Milestone set version** by reference, since that never changes ([0052](./0052-schedules-are-built-against-a-milestone-set-version-which-never-changes.md)), and copies of the Pay group's **Pay frequency**, **Period start** and **Pay date** rule, each Milestone's Parties by id with their **Country** and **Region** at the time, and the Working week of each Country it used. For each **Milestone**, the **Pay date** included, it stores the date it landed on and the date its gap alone gave. Party names aren't copied: they're read live. (_Amended by [0063](./0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md): it copies its Parties' Closures and Worked Holidays too._)

**It keeps no Holiday data**: no names and no dates, and not why a date moved. HolidayAPI's terms make us delete what we took from it when the licence lapses ([0030](./0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md)), so a Schedule holding Holidays would be purged with them, Live ones included. Its own derived dates are ours and stay. Why a date moved (the Holiday, or a day outside the Working week) is worked out again from the Copy whenever it's shown, and a tooltip falls back to "Moved from …" when today's data gives no reason. The calendar view shows Holidays from the Copy as it is now, too.

## Considered Options

- **Storing the Holidays each Schedule moved around**, or the reasons with their names: it explains a Live Schedule's moves for good, but it's HolidayAPI's data, and the purge would have to reach every Schedule.
- **No copies, only references to the Pay group and Parties**: an edit would silently change what an old Schedule says it was built from, and a replacing Draft couldn't name the input that changed.

## Consequences

- After a purge or a Holiday edit, an older Schedule's moves may not match the Holidays the calendar shows beside it. Its landed dates still stand.
- Whether a Draft still matches is a comparison of its dates and copies with a fresh calculation, so a changed Holiday makes a Draft **Out of date** without being stored in it.
