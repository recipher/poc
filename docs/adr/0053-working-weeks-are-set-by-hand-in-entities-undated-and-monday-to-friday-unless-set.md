# Working weeks are set by hand in Entities, undated, and Monday to Friday unless set

Schedules needs each **Country**'s **Working days**: the days of its **Working week** that aren't **Holidays**. **Entities keeps the Working weeks, and Administrators set them by hand** in its Settings section. A **Country** nobody has set works Monday to Friday. A migration seeds the thirteen Countries that timeanddate.com lists with other weeks, made by System. From then on, the list is the Administrators' to change: to add a Country, to remove one, or to set one to Monday to Friday, to ignore its rule. A Country set to Monday to Friday stays in the list, as a choice someone made, and behaves like one nobody has set. **A Working week has no dates**: a change holds for every day Schedules works out, past and future.

## Considered Options

- **Weekends from Holidays' Sync.** HolidayAPI, Holidays' outside source, gives each Country's weekend, and Sync could keep it beside the Holidays, corrected by hand the same way. But only Schedules reads Working weeks, and the Administrators want to choose them, not follow a source. Keeping them in Holidays would also mean a Copy in Entities, and the Events to fill it, for no gain.
- **Dated Working weeks**, each holding from a day until the next. Countries do change their weekends: the UAE moved from Friday–Saturday to Saturday–Sunday in 2022. Dates would keep schedules either side of a change right, but nothing yet needs schedules across one, and every edit would need a date.
- **Leaving a Country set to Monday to Friday out of the list.** Then it would disappear in the middle of an edit, since each toggle saves at once, and a newly added Country would leave the list straight away.

## Consequences

- If a Country changes its weekend, changing its Working week moves the dates Schedules works out for the weeks before the change as well.
- A Working week is per Country, not per **Region**, because a **Party** is in a Country. When Parties gain Regions, this needs revisiting (_revisited by [0058](./0058-a-partys-working-days-follow-its-countrys-working-week-and-its-regions-holidays.md): Holidays apply per Region, and the Working week stays per Country_).
- Working weeks announce no Events: nothing outside Entities reads them yet (_revisited by Time v2, [#667](https://github.com/recipher/poc/issues/667): Time keeps a Copy of each Country's Working week to count Working days, so Entities announces them as record Events through its outbox, `Working week added` and `Working week changed`, a removal a `changed` with `removed` true, and `npm run announce` sends `Working week announced` for each_).
