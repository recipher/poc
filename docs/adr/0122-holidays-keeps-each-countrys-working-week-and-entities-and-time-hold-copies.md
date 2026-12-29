# Holidays keeps each Country's Working week, and Entities and Time hold Copies

A **Working week** is a fact about a **Country**, as its **Holidays** are, and two Apps count **Working days** from both: Entities for **Schedules**, and Time for **Leave** and **Absence**. So **Holidays keeps the Working weeks**, their History and their Events, on a Working Weeks section of its own, and Entities and Time each keep a **Copy**, as they do of Holidays.

**Administrators set them by hand**, and a Country nobody has set works Monday to Friday. A migration seeds the thirteen Countries timeanddate.com lists with other weeks, made by System. From then on the list is the Administrators' to change: to add a Country, to remove one, or to set one to Monday to Friday. One set to Monday to Friday stays in the list, as a choice someone made, and counts like one nobody has set. **A Working week has no dates**, so a change holds for every day, past and future, and it is per Country, never per **Region** ([0058](./0058-a-partys-working-days-follow-its-countrys-working-week-and-its-regions-holidays.md)).

## Considered Options

- **Entities keeps them**, in its Settings section. We did this at first, because only Schedules read them, and a Copy in Entities would have gained nothing. Dropped once Time counted from them too: they belong to neither App that reads them, and an Administrator looks for them beside a Country's Holidays.
- **Only the screen moves**, writing to Entities' data. No App writes another's records, and Holidays would need a way in that nothing else has.
- **Weekends from Holidays' Sync.** HolidayAPI gives each Country's weekend, but the Administrators want to choose them, not follow a source.
- **Dated Working weeks**, each holding from a day until the next. Countries do change their weekends, as the UAE did in 2022, but nothing yet needs dates across such a change, and every edit would need one.
- **Leaving a Country set to Monday to Friday out of the list.** It would disappear in the middle of an edit, as each day saves at once, and a Country just added would leave straight away.
- **Carrying over Entities' rows and History** with a script run on each stage. Only `qa` had any, with one User, so Holidays starts from the seed instead.

## Consequences

- A change reaches Schedules by Event, so moments later rather than at once.
- Holidays' Working weeks have new ids, and versions from 1. What Entities and Time held before is kept at version 0, so it stands until Holidays announces that Country, and any version from Holidays replaces it.
- A Country changed in Entities, and not among the thirteen, keeps its old Working week in the Copies until someone sets it in Holidays.
- Changing a Working week also moves the dates worked out for weeks before the change.
