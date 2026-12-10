# A Milestone's gap is calendar days, and Schedules move it off non-working days away from the Pay date

A **Milestone set** is a chain of **Milestones** out from the **Pay date**, before it and after it. **Each Milestone stores only its gap to its neighbour on the Pay date's side, in calendar days**, from 0 to one **Pay period**'s length, and which side of the Pay date it's on. Schedules, a later section of Entities, works out each date from that gap. A date that isn't a working day in every one of the Milestone's **Parties**' **Countries** moves away from the Pay date: earlier for a Milestone before it, later for one after it. The Milestones further out then count their gaps from where it lands. The direction follows from the side, so a Milestone stores no setting for it, as ADR 0049 does for the Pay date.

## Considered Options

- **Gaps in working days**, counted in the Milestone's Parties' Countries, so that no date ever needs moving. But one set is shared by Pay groups in many Countries, and a gap of working days would be a different length in each. In calendar days it reads the same for every Pay group, and only a date that lands on a non-working day moves.
- **Each Milestone's offset from the Pay date**, rather than from its neighbour: moving one Milestone off a holiday would then leave the next where it was, so two Milestones could swap order or land on the same day. With a chain and cascading moves, the order always holds.
- **A direction stored on each Milestone**, moving it before or after: nothing needs a Milestone before the Pay date to move later, or one after it to move earlier, so the setting would only be a way to get it wrong.

## Consequences

- A gap of 0 is allowed: two Milestones can fall on the same day, and moving one moves the other with it.
- Since gaps add up, a set can reach back into the previous Pay period, or forward past the next, especially for Weekly. Schedules must allow for that.
- A **Pay group** follows its Pay frequency's default Milestone set, of its kind (an **Internal milestone set** for an **Internal Legal Entity**'s, an **External milestone set** otherwise), unless it names its own, as it follows its Legal Entity's **Payroll provider** in ADR 0050. Anything that reads a Pay group's Milestone set must work out the effective one.
