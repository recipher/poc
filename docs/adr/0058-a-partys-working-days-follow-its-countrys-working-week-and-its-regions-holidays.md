# A Party's Working days follow its Country's Working week and its Region's Holidays

0053 kept the **Working week** per **Country** because a **Party** was only in a Country, and said to revisit that when Parties gained **Regions** ([0053](./0053-working-weeks-are-set-by-hand-in-entities-undated-and-monday-to-friday-unless-set.md)). Holidays already keeps a **Holiday** for a whole Country or for some of its Regions, and a Legal Entity and a Payroll provider may have a Region. So **a Party's Working days are its Country's Working week, less the Holidays kept for the whole Country and, if it has a Region, those kept for its Region. The Working week stays per Country.** A Holiday makes its **Observed date** non-working when it has one, else its date. **Removed** and **Dropped** ones don't count, **Added** and **Corrected** ones do as they stand. Nothing else is non-working: no Party has days of its own (_superseded by [0063](./0063-a-legal-entity-account-or-payroll-provider-has-closures-and-worked-holidays-of-its-own.md): a Legal Entity, Account or Payroll provider has Closures and Worked Holidays_).

## Considered Options

- **Working weeks per Region too**: a second level of Administrators' settings, for weekends that differ within a Country, which no one has asked for.
- **Holidays for the whole Country only**, ignoring Regions: a Party in Scotland would work on its bank holidays and not on England's alone, which isn't how they're paid.

## Consequences

- An Account has no Region, so as a Party it gets only its Country's whole-Country Holidays.
- Changing a Party's Region changes the Working days its later Schedules use; a Schedule already made keeps the Region it was built with ([0059](./0059-a-schedule-copies-what-it-was-built-from-except-holidays.md)).
