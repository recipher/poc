# A Pay group stores the structure of its Pay dates, and Schedules calculates them

Every **Legal Entity** in Entities has one or more **Pay groups**, each with a **Pay frequency** and a rule for its **Pay dates**. **A Pay group stores only that structure, never the dates themselves.** Its Pay frequency, the day its Pay periods are counted from (Weekly, Fortnightly and Four-weekly only), and its Pay date rule, one of a fixed set of kinds relative to the Pay period: the last day of the period, N days before it ends, N days after it ends, a weekday of or after it, or a day of the period's month or the next (Monthly only). (_Amended by [0090](./0090-quarterly-half-yearly-and-annual-pay-periods-count-in-months-and-no-pay-date-rule-depends-on-another-cycle.md): three more Pay frequencies, Quarterly, Half-yearly and Annually, counted in months from a Period start, and `day-of-month` beyond Monthly._) Its page describes the rule in words. It lists no dates.

**Working out Pay dates belongs to Schedules alone**, a later section of Entities, which will also bring in each **Country**'s **Holidays** and the **Milestones** of each Pay period. It moves a date that lands on a non-working day by a fixed rule: to the working day before, or to the working day after when the date falls after its Pay period ends. A Pay group has no setting for this, so nothing stores it.

## Considered Options

- **A preview of a Pay group's next Pay dates**, so an Administrator can check the rule does what they meant: until Schedules has a Copy of Holidays, it could only skip weekends, so it would show wrong dates around public holidays, and it would be a second calculation to keep in step with Schedules'.
- **Storing each Pay group's working-day adjustment** (before, after, none) now, for Schedules to apply later: nothing would read it yet, and the rule is fixed.
- **Storing calculated Pay dates on the Pay group**: they'd go stale with every edit to its rule and every change to a Country's Holidays, so editing would need a recalculation, and that's Schedules' job.

## Consequences

- Editing a Pay group's Pay frequency or rule changes only the dates Schedules will work out. While nothing stores Pay dates, every field is editable. Once Schedules stores them or something hangs off them, editing needs revisiting (_amended by [0060](./0060-a-pay-groups-pay-frequency-and-period-start-are-fixed-once-it-has-a-live-schedule.md): the Pay frequency and Period start are fixed once a Pay group has a Live Schedule_).
- Each Pay date rule can push a date no further than the following Pay period, so Schedules can rely on every Pay date falling in its own period or the next one.
