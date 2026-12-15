# A Legal Entity, Account or Payroll provider has Closures and Worked Holidays of its own

0058 said no **Party** has days of its own ([0058](./0058-a-partys-working-days-follow-its-countrys-working-week-and-its-regions-holidays.md)), but Parties don't all keep their **Country**'s **Holidays**: a Payroll provider works through Easter Monday, or a Legal Entity closes on 24 December. An **Operations team** already gets the days it wants, because it's ours, and Administrators correct the Holidays **App**'s list to suit us. **So a Legal Entity, an Account and a Payroll provider each have Closures and Worked Holidays of their own, and an Operations team has none.** A **Closure** is one date the Party doesn't work, with a name if one is given. A **Worked Holiday** is one date it works, though it's one of its Holidays. A Worked Holiday is kept by date, not by Holiday, so it does nothing on a date with no Holiday, and it never makes a day outside the **Working week** a working one. A Party's **Working days** are 0058's, plus its Worked Holidays, less its Closures. The Holidays App's list, as corrected, stays every Party's baseline.

- **Kept with their Party.** A Legal Entity's and a Payroll provider's are kept in Entities, an Account's in Account. Each edit is a **Change** to its Party, in its **History**. An Account's are told to its **Owners** as **Notifications**, as any Change to it is.
- **Shared only where read.** Account's record Events carry an Account's Closures and Worked Holidays as two optional lists, a missing one meaning none, into Entities' **Copy** ([0014](./0014-apps-share-data-by-events-into-copies.md)). Since no Copy has any yet, nothing needs announcing again. A Legal Entity's Event now carries them too, for Time, whose Workers' Working days take their Legal Entity's dates and not their Account's ([0082](./0082-a-workers-working-days-take-their-legal-entitys-closures-and-worked-holidays-not-their-accounts.md)).
- **Copied by a Schedule.** A **Schedule** copies each of its Parties' Closures and Worked Holidays within its span, unlike Holidays ([0059](./0059-a-schedule-copies-what-it-was-built-from-except-holidays.md)): they're ours, and the HolidayAPI purge never reaches them ([0030](./0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md)). So a move a Closure or a Worked Holiday made is explained for good.
- **Edited on a Holidays tab of the Party's page.** It lists the Party's Holidays for one year, beside its Closures, with a form for adding a Closure at the top. Removing a Holiday makes a Worked Holiday on its **Observed date**, if it has one, or on its date if not. Restoring the Holiday deletes the Worked Holiday. So **Account keeps a Copy of Country-years too**, filled from Holidays' snapshots exactly as Entities' is ([0055](./0055-holidays-announces-each-country-year-as-a-snapshot-that-replaces-entities-copy-of-it.md)), refilled by `npm run announce` and reached by the purge ([0056](./0056-holidays-purge-reaches-entities-copy-by-announcing-each-country-year-again.md)).

## Considered Options

- **Operations teams' own Closures and Worked Holidays too.** It's even, but our days would then be corrected in two places: the Holidays App's list and each team's dates.
- **Keeping them in the Holidays App.** Only Administrators see it, it knows no Parties, and its list is the public holidays every Party starts from.
- **An Account's edited in Entities.** It already holds the Holidays, but an Account's details are Account's to change.
- **An Account's as a record of their own**, with their own Events, Copy and History. It means more shapes in `@poc/events` for no gain over the Account's own record, which already carries its members.
- **An Account's tab listing only its Closures and Worked Holidays**, without a Holidays Copy in Account, a Worked Holiday added by its date. It needs no second Copy, but it can't show what's being worked.
- **Worked days that make any date working**, a Saturday included. It cuts across the Working week, which is per Country.

## Consequences

- `AccountSubscriber`'s rule widens to `Holidays changed` and `Holidays announced` from `poc.holidays`. It's a change to the pattern, with no new AWS resource. On each stage, after Account's Copy is deployed, `npm run announce` refills it.
- A Worked Holiday whose Holiday is Removed, Dropped or moved stays, inert, and its tab shows it by its date.
- A changed Closure or Worked Holiday makes the **Drafts** it affects **Out of date**. **Live** Schedules keep the copies they were built with.
- An Account has no **Region**, so its tab lists only its Country's whole-Country Holidays.
