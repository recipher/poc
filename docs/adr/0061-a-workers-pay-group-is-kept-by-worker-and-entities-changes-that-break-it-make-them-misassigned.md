# A Worker's Pay group is kept by Worker, and Entities' changes that break it make them Misassigned

A **Worker** is paid in at most one **Pay group**, whose **Legal Entity** must be in the Worker's **Country** and either Internal or the Worker's **Account**'s. **The Pay group is a field on the Worker, kept by the Worker App, which checks the rules against its Copies of Pay groups and Legal Entities** ([0014](./0014-apps-share-data-by-events-into-copies.md)). The rules can break from either side. Worker refuses a change of its own that would break them, a new Country or Account, until an **Administrator** changes or clears the Pay group. Entities keeps a Copy of Workers only to list them ([0064](./0064-entities-copies-workers-to-list-them-and-to-show-an-eor-workers-account-its-employer-of-record.md)), never to judge their assignment, so it never refuses a change to a Legal Entity's Country, or the Archiving of a Pay group or Legal Entity. Instead, when the Event reaches Worker's Copy, the Workers it affects become **Misassigned**: they keep their Pay group, shown with a warning and found by a filter on the Worker list, until an Administrator moves them. Nobody is sent a Notification.

## Considered Options

- **Entities keeps the assignment, as a list of Workers on each Pay group**: Entities would need a Copy of Workers to check their Country and Account, and every change to a Worker's Country or Account would have to reach it before it could be refused.
- **Entities refuses a change that would break a Worker's assignment**: it needs that same Copy of Workers, and the Copy lags, so it could still let a change through.
- **Clearing the Pay group automatically, by System**: someone would stop being paid without anyone deciding it.

## Consequences

- Changing a Pay group's Pay frequency or Period start once it has a Live Schedule means adding a new Pay group and Archiving the old one ([0060](./0060-a-pay-groups-pay-frequency-and-period-start-are-fixed-once-it-has-a-live-schedule.md)), which makes all of its Workers Misassigned until each is moved.
- A Worker's Pay group is current only, with no dates. Who was in a Pay group for a past **Pay period** is found from Workers' Histories.
