# Home reads Copies first and streams only what another App must work out

**Home** shows each **User** what's happening across the suite: **Workers**, **Accounts**, **Legal Entities**, **Pay runs**, **Time off**, **Schedules**. Every one belongs to another **App**, in a database Home may not read ([0010](./0010-each-app-owns-its-database.md)) and that may be paused, taking 15 seconds or more to resume ([0011](./0011-aurora-serverless-over-pg-in-a-vpc-with-docker-locally.md)). Home is the page everyone opens first, so it can't wait for the slowest App behind it. **So each thing Home shows comes one of three ways, by what kind of thing it is**: a record, from a **Copy** in Home's own database; whether an App is open, from the **Maintenance** switch; and what only its App can work out, over HTTP from that App, streamed in after the page.

- **Records come from Copies** ([0014](./0014-apps-share-data-by-events-into-copies.md)): Workers, Accounts, Legal Entities, **Pay groups** and Pay runs. Anything Home can count, list or derive from those five it does in SQL, so it's on the page from the first paint and changes by **Nudge** ([0016](./0016-pages-hear-nudges-over-realtime-each-app-nudging-its-own.md)). For Pay runs, **Track**'s **Events** gained the whole Pay run with its **Milestones**, and Home's Copy takes no other.
- **Where Home derives what another App also does, it uses that App's rule.** **Misassigned** is Worker's, **Overdue** and which Pay runs are active are Track's. A figure on Home links to that App's own list of them, so the two have to agree.
- **Maintenance comes straight from the switch** ([0048](./0048-maintenance-is-a-runtime-switch-in-ssm-checked-before-sign-in-with-subscribers-paused-behind-sqs.md)), which Home's server already reads and caches. While an App is under Maintenance, Home still shows its Copies of that App's records, marked, with their links. It marks by the one App that owns the figure or panel, not by each App whose records it touches.
- **What only its App can work out is asked for**, from an endpoint made for Home, `GET /home`: **Time**'s, for a **Balance**, a **Missing** **Timesheet** day or who's off, which follow from **Policies** and holidays Home doesn't hold; and **Entities**', for the **Draft** Schedules and which are **Out of date**, which means calculating each again. Home proves the User to them with its own credential ([0107](./0107-home-proves-the-user-to-an-app-it-reads-from-with-a-signing-key-of-its-own.md)), one round trip to each App.
- **Those answers never hold up the page.** Its loader returns them as promises, and each part fills in as its answer arrives. An App that's slow, shut, failing or a deploy behind costs its own part of the page and nothing else.
- **FGA still decides who sees what** ([0036](./0036-the-check-lives-in-poc-fga-asked-live-as-the-requests-user-and-an-external-app-asks-fga-itself.md)). Without its answer Home shows only a retry.

## Considered Options

- **Everything from Copies**, Time off and Draft Schedules included: one way to read, and always fast. But Home would have to work out Balances and Out of date itself, from Copies of Policies, holidays and working patterns, and be wrong whenever its rules fell behind Time's or Entities'. It would also hold the holiday data that [0030](./0030-a-lapsed-holidayapi-licence-is-purged-by-a-script-that-deletes-history.md) limits.
- **Everything over HTTP**: no Copies to fill or lag. But each visit would wake every paused cluster behind it, and an App that's down would take its share of Home with it, where a Copy keeps showing.
- **The Assistant's Tools** ([0092](./0092-apps-offer-the-assistant-tools-over-plain-http-asked-for-at-run-time.md)) as the endpoints: they exist already. But their shapes are written for a model to read and change to suit it, one page of Home would take several calls, and Home would hold a credential that can run a Tool.
- **Asking each App before the page is sent**: no streaming. But one paused cluster would leave the whole page blank for its 15 seconds.

## Consequences

- A Copy lags its App by a second or two, so a figure can briefly differ from the list it links to.
- A rule Home shares with another App is written twice, once in each. Home's says where the other is, and a change to one must change the other.
- A Copy starts empty, or without the columns a deploy adds, until its App runs `npm run announce` ([0045](./0045-a-copy-is-refilled-by-an-announced-event-that-a-hand-run-script-publishes.md)). Until then Home's figures on that stage are short.
- What comes over HTTP hears no Nudge: it's read again on the next visit, on coming back to the tab, or on a retry.
