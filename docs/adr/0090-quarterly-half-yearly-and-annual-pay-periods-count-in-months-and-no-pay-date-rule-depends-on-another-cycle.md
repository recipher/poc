# Quarterly, Half-yearly and Annual Pay periods count in months, and no Pay date rule depends on another Cycle

Status: Proposed

Supplementary cycles ([0089](./0089-a-pay-group-keeps-its-regular-cycle-with-supplementary-cycles-and-off-cycles-beside-it.md)) pay bonuses and commission quarterly, half-yearly or yearly, which ADR 0049's five **Pay frequencies** can't express. **There are three more, Quarterly, Half-yearly and Annually, open to every Cycle, Regular cycles included.** Their **Pay periods** count in whole months (3, 6 or 12) from a **Period start** on the 1st of a month. So a quarter can run out of step with the calendar, and a year can follow a financial year. Period start now belongs to two kinds of frequency: Weekly, Fortnightly and Four-weekly count in days from any day, and the three new ones count in months from the 1st. Monthly and Semi-monthly stay on the calendar.

**The Pay date rule kinds stay ADR 0049's five, and each works for every frequency.** For the new frequencies, `day-of-month` means a day of the period's last month or the month after. `days` stays capped at the period's length (92, 184 and 366 days), so no Pay date goes past the following Pay period, as 0049 requires. A Pay date that lands on a non-working day moves by 0049's fixed rule.

**No rule depends on another Cycle's dates**, such as "5 days after the regular Pay date". Every Cycle's rule counts only from its own Pay period.

## Considered Options

- **A rule relative to the Regular cycle's Pay date**: one Schedule would then depend on another's state (Draft, Live or Superseded) and its versions, and Pay periods would have to be matched across frequencies. A Supplementary cycle with the same frequency and a `days-after-end` or `day-of-month` rule gets close to the same dates.
- **New frequencies for Supplementary cycles only**: a Pay group paid quarterly is real too, and one list is simpler than two.
- **Calendar quarters and years with no Period start**: many bonus and financial years don't start in January.

## Consequences

- Each Pay frequency has a default **Internal milestone set** and **External milestone set**, so a migration seeds six more for the new frequencies, plus two for the new **Off-cycle milestone set** pool. Like v1's, each holds only the Pay date and skips a pair that already has a default.
- A Milestone's gap may now reach 366 days in the database. The App holds each set to its frequency's period length, and an Off-cycle milestone set to 31 days.
