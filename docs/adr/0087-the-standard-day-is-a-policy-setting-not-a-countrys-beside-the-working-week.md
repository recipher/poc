# The Standard day is a Policy setting, not a Country's beside the Working week

A **Worker** without a **Working pattern** works their **Country**'s **Working week**, so counting in hours needs to know how long each of those days is. **That length, the Standard day, is a Policy setting**: 8h on the **Default Policy**, and any **Country Policy** or **Account Policy** may set another, inherited down the layers like the Policy's other settings. **Administrators** set it in the Policy grid. It also gives the Policy's **full-time week** its default (Working week × Standard day) and a **Timesheet**'s **Expected** length on a day no Working pattern covers. A change **Recounts** the Time off still to come of the Policy's Workers with no Working pattern on those dates, in Types counted in hours. Days gone keep their count, as for a **Fixed** or **Floating Holidays** change.

## Considered Options

- **Beside the Working week, per Country**, in Entities then and in Holidays now ([0122](./0122-holidays-keeps-each-countrys-working-week-and-entities-and-time-hold-copies.md)): only Time reads it, so it would add a field to the `@poc/events` contract ([0024](./0024-the-shell-app-contract-changes-by-expand-and-contract-guarded-by-a-deploy-time-floor.md)) and a Copy, for no gain. Working weeks themselves stayed out of Holidays by the same argument, until Time read them too. It would also give one value for a whole Country, where an employer with a 7h 30m day needs their own.
- **A per-Country setting on a Time Settings screen**: a new screen for one figure, and still not per employer.

## Consequences

- The Working week is unchanged. (_It stayed in Entities until [0122](./0122-holidays-keeps-each-countrys-working-week-and-entities-and-time-hold-copies.md) moved it to Holidays._) In v5 a Working week change Recounts only Workers without a Working pattern, on dates no pattern covers.
- A Policy whose Types all count in days still has a Standard day, as it feeds the full-time week and the Timesheet's Expected column.
